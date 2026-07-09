import React, { useState, useEffect, useRef } from "react";

const STORAGE_KEY = "noble-house-invoice-app";
const DRAFT_STORAGE_KEY = "noble-house-invoice-app-draft";

function uid() {
  return crypto.randomUUID();
}

function money(n) {
  const num = Number(n) || 0;
  return num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function lineTotal(line) {
  return (Number(line.quantity) || 0) * (Number(line.amount) || 0);
}

// Groups invoice history records by calendar month (based on invoiceDate), most recent
// month first, with invoices within each month sorted by invoice number ascending.
function groupInvoicesByMonth(history) {
  const map = new Map();
  history.forEach((inv) => {
    const d = new Date(inv.invoiceDate + "T00:00:00");
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString(undefined, { year: "numeric", month: "long" });
    if (!map.has(key)) map.set(key, { key, label, invoices: [] });
    map.get(key).invoices.push(inv);
  });
  const groups = Array.from(map.values());
  groups.sort((a, b) => (a.key < b.key ? 1 : -1));
  groups.forEach((g) => g.invoices.sort((a, b) => (Number(a.invoiceNumber) || 0) - (Number(b.invoiceNumber) || 0)));
  return groups;
}

// ---------- Minimal, dependency-free CSV parser ----------
// Handles quoted fields (with embedded commas/newlines/escaped "" quotes) and both
// CRLF and LF line endings. Returns raw string rows keyed by lowercased header names.

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const len = text.length;

  function pushField() {
    row.push(field);
    field = "";
  }
  function pushRow() {
    pushField();
    rows.push(row);
    row = [];
  }

  while (i < len) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          inQuotes = false;
          i += 1;
        }
      } else {
        field += ch;
        i += 1;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i += 1;
    } else if (ch === ",") {
      pushField();
      i += 1;
    } else if (ch === "\r") {
      i += 1;
    } else if (ch === "\n") {
      pushRow();
      i += 1;
    } else {
      field += ch;
      i += 1;
    }
  }
  if (field.length > 0 || row.length > 0) pushRow();

  const nonEmptyRows = rows.filter((r) => r.some((c) => c.trim() !== ""));
  if (nonEmptyRows.length === 0) {
    throw new Error("That file doesn't have any data in it.");
  }

  const headers = nonEmptyRows[0].map((h) => h.trim().toLowerCase());
  const dataRows = nonEmptyRows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = (r[idx] || "").trim();
    });
    return obj;
  });

  return { headers, rows: dataRows };
}

// Reads the first sheet of an Excel workbook into the same { headers, rows } shape that
// parseCsv produces, so downstream validation/mapping code doesn't care which format the
// file was. Numbers and formulas are read as their computed values, then stringified.
// The xlsx library is dynamically imported here so its (fairly large) bundle is only
// fetched when someone actually uploads an Excel file, not on every page load.
async function parseXlsx(arrayBuffer) {
  const XLSX = await import("xlsx");
  let workbook;
  try {
    workbook = XLSX.read(arrayBuffer, { type: "array" });
  } catch (err) {
    throw new Error("Couldn't read that Excel file. Make sure it's a valid .xlsx file.");
  }
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error("That Excel file doesn't have any sheets in it.");
  }
  const sheet = workbook.Sheets[firstSheetName];
  const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });

  const nonEmptyRows = raw.filter((r) => Array.isArray(r) && r.some((c) => String(c).trim() !== ""));
  if (nonEmptyRows.length === 0) {
    throw new Error("That file doesn't have any data in it.");
  }

  const headers = nonEmptyRows[0].map((h) => String(h).trim().toLowerCase());
  const dataRows = nonEmptyRows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, idx) => {
      const cell = r[idx];
      obj[h] = cell == null ? "" : String(cell).trim();
    });
    return obj;
  });

  return { headers, rows: dataRows };
}

// Detects whether an uploaded file is CSV or Excel (by extension, falling back to MIME
// type), and reads it into the shared { headers, rows } shape either way.
function detectFileFormat(file) {
  const name = (file.name || "").toLowerCase();
  if (name.endsWith(".xlsx") || name.endsWith(".xls")) return "excel";
  if (name.endsWith(".csv")) return "csv";
  if (file.type && file.type.includes("spreadsheet")) return "excel";
  return "csv";
}

function readImportFile(file) {
  return new Promise((resolve, reject) => {
    const format = detectFileFormat(file);
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Couldn't read that file."));
    if (format === "excel") {
      reader.onload = () => {
        parseXlsx(reader.result).then(resolve, reject);
      };
      reader.readAsArrayBuffer(file);
    } else {
      reader.onload = () => {
        try {
          resolve(parseCsv(String(reader.result)));
        } catch (err) {
          reject(err);
        }
      };
      reader.readAsText(file);
    }
  });
}

// Validates that a parsed { headers, rows } result has the required columns, throwing a
// clear error if the file is malformed or missing something so callers can show it inline
// instead of crashing.
function validateRequiredColumns(headers, requiredColumns) {
  const missing = requiredColumns.filter((c) => !headers.includes(c));
  if (missing.length > 0) {
    throw new Error(`This file is missing the required column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.`);
  }
}

function mapClientRows({ headers, rows }) {
  validateRequiredColumns(headers, ["name", "address"]);
  const parsed = rows
    .map((r) => ({ name: (r.name || "").trim(), address: (r.address || "").trim(), email: (r.email || "").trim() }))
    .filter((r) => r.name);
  if (parsed.length === 0) {
    throw new Error("No rows with a name were found in that file.");
  }
  return parsed;
}

function mapServiceRows({ headers, rows }) {
  validateRequiredColumns(headers, ["name", "description", "price"]);
  const parsed = rows
    .map((r) => ({
      name: (r.name || "").trim(),
      description: (r.description || "").trim(),
      defaultAmount: Number(r.price) || 0,
    }))
    .filter((r) => r.name);
  if (parsed.length === 0) {
    throw new Error("No rows with a name were found in that file.");
  }
  return parsed;
}

// Splits imported rows into duplicates (name matches an existing entry, case-insensitive)
// and brand-new rows, so the caller can ask how to handle the duplicates before importing.
function detectImportDuplicates(importedRows, existingList) {
  const existingKeys = new Set(existingList.map((item) => item.name.trim().toLowerCase()));
  const duplicates = [];
  const newRows = [];
  importedRows.forEach((row) => {
    const key = row.name.trim().toLowerCase();
    if (key && existingKeys.has(key)) duplicates.push(row);
    else newRows.push(row);
  });
  return { newRows, duplicates };
}

const C = {
  navy: "#1B2A41",
  navyDeep: "#101B2C",
  navyLight: "#2D4263",
  brass: "#B8893C",
  brassDark: "#9A7230",
  brassLight: "#E8D5B0",
  teal: "#3C7A6E",
  tealDark: "#2E5F55",
  cream: "#FAF7F1",
  border: "rgba(27,42,65,0.14)",
};

// ---------- Reusable styled primitives ----------

function Btn({ variant = "secondary", size = "md", icon, children, style, ...props }) {
  const sizes = {
    sm: { padding: "6px 12px", fontSize: 13 },
    md: { padding: "9px 16px", fontSize: 14 },
  };
  const variants = {
    primary: {
      background: C.brass,
      color: "#fff",
      border: `1px solid ${C.brassDark}`,
      boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
    },
    navy: {
      background: C.navy,
      color: "#fff",
      border: `1px solid ${C.navyDeep}`,
      boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
    },
    accent: {
      background: "#FFFDF8",
      color: C.navy,
      border: `1.5px solid ${C.brass}`,
      boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
    },
    secondary: {
      background: "#fff",
      color: C.navy,
      border: `1px solid ${C.border}`,
      boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
    },
    ghost: {
      background: "transparent",
      color: "var(--color-text-secondary)",
      border: "1px solid transparent",
    },
    danger: {
      background: "#fff",
      color: "#B3261E",
      border: "1px solid rgba(179,38,30,0.35)",
    },
  };
  return (
    <button
      {...props}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        fontWeight: 500,
        borderRadius: 8,
        cursor: props.disabled ? "default" : "pointer",
        opacity: props.disabled ? 0.55 : 1,
        transition: "filter 0.12s ease, transform 0.05s ease",
        ...sizes[size],
        ...variants[variant],
        ...style,
      }}
    >
      {icon && <Icon name={icon} size={15} />}
      {children}
    </button>
  );
}

const ICONS = {
  x: (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <line x1="6" y1="6" x2="18" y2="18" />
      <line x1="18" y1="6" x2="6" y2="18" />
    </svg>
  ),
  trash: (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  ),
  plus: (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  ),
  refresh: (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a9 9 0 1 1-2.6-6.4" />
      <polyline points="21 4 21 9 16 9" />
    </svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  ),
  "chevron-up": (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="18 15 12 9 6 15" />
    </svg>
  ),
  "chevron-down": (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  ),
  "building-skyscraper": (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="6" y="3" width="12" height="18" rx="1" />
      <line x1="9" y1="7" x2="9" y2="7.5" />
      <line x1="15" y1="7" x2="15" y2="7.5" />
      <line x1="9" y1="11" x2="9" y2="11.5" />
      <line x1="15" y1="11" x2="15" y2="11.5" />
      <line x1="9" y1="15" x2="9" y2="15.5" />
      <line x1="15" y1="15" x2="15" y2="15.5" />
      <line x1="10" y1="21" x2="10" y2="18" />
      <line x1="14" y1="21" x2="14" y2="18" />
    </svg>
  ),
};

function Icon({ name, size = 16 }) {
  const svg = ICONS[name];
  if (!svg) return null;
  return <span style={{ display: "inline-flex", width: size, height: size, lineHeight: 0 }}>{svg}</span>;
}

function IconBtn({ icon, label, variant = "ghost", style, ...props }) {
  const variants = {
    ghost: { background: "transparent", color: "var(--color-text-secondary)", border: "1px solid transparent" },
    secondary: { background: "#fff", color: C.navy, border: `1px solid ${C.border}` },
    danger: { background: "transparent", color: "#B3261E", border: "1px solid transparent" },
  };
  return (
    <button
      {...props}
      aria-label={label}
      style={{
        width: 32,
        height: 32,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 7,
        cursor: "pointer",
        ...variants[variant],
        ...style,
      }}
    >
      <Icon name={icon} />
    </button>
  );
}

function Select({ value, onChange, children, style, ...props }) {
  return (
    <div style={{ position: "relative", width: "100%", ...style }}>
      <select
        value={value}
        onChange={onChange}
        {...props}
        style={{
          width: "100%",
          appearance: "none",
          WebkitAppearance: "none",
          background: "#fff",
          border: `1px solid ${C.border}`,
          borderRadius: 8,
          padding: "10px 36px 10px 12px",
          fontSize: 14,
          color: C.navy,
          cursor: "pointer",
        }}
      >
        {children}
      </select>
      <span
        style={{
          position: "absolute",
          right: 12,
          top: "50%",
          transform: "translateY(-50%)",
          color: "var(--color-text-tertiary)",
          pointerEvents: "none",
        }}
      >
        <Icon name="chevron-down" size={14} />
      </span>
    </div>
  );
}

// Multi-select checklist popover for picking several clients at once
function MultiClientPicker({ clients, selectedIds, onToggle, onAddAll, onClose }) {
  const [query, setQuery] = useState("");
  const filtered = clients.filter((h) => h.name.toLowerCase().includes(query.toLowerCase()));
  const ref = useRef(null);

  useEffect(() => {
    function handleClick(e) {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [onClose]);

  return (
    <div
      ref={ref}
      style={{
        position: "absolute",
        top: "calc(100% + 8px)",
        left: 0,
        right: 0,
        background: "#fff",
        border: `1px solid ${C.border}`,
        borderRadius: 10,
        boxShadow: "0 8px 24px rgba(16,27,44,0.16)",
        zIndex: 20,
        overflow: "hidden",
      }}
    >
      <div style={{ padding: 10, borderBottom: `1px solid ${C.border}` }}>
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search clients..."
          style={{ width: "100%", border: `1px solid ${C.border}`, borderRadius: 7, padding: "8px 10px", fontSize: 14 }}
        />
      </div>
      <div style={{ padding: "8px 10px", borderBottom: `1px solid ${C.border}` }}>
        <Btn size="sm" variant="ghost" onClick={onAddAll} style={{ width: "100%" }} disabled={clients.length === 0}>
          Select all clients
        </Btn>
      </div>
      <div style={{ maxHeight: 280, overflowY: "auto" }}>
        {filtered.length === 0 && (
          <p style={{ padding: "14px 16px", fontSize: 13, color: "var(--color-text-tertiary)", margin: 0 }}>No clients match.</p>
        )}
        {filtered.map((h) => {
          const checked = selectedIds.includes(h.id);
          return (
            <label
              key={h.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "9px 14px",
                cursor: "pointer",
                fontSize: 14,
                background: checked ? "rgba(184,137,60,0.08)" : "transparent",
              }}
            >
              <input type="checkbox" checked={checked} onChange={() => onToggle(h.id)} style={{ width: 16, height: 16, accentColor: C.brass }} />
              <span style={{ color: C.navy }}>{h.name || "(unnamed client)"}</span>
            </label>
          );
        })}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", padding: 10, borderTop: `1px solid ${C.border}`, background: C.cream }}>
        <span style={{ fontSize: 12, color: "var(--color-text-secondary)", alignSelf: "center" }}>
          {selectedIds.length} selected
        </span>
        <Btn size="sm" variant="navy" onClick={onClose}>Done</Btn>
      </div>
    </div>
  );
}

// Multi-select checklist popover for adding several services to a client at once.
// Filters by "starts with" on the service name, and asks for confirmation before
// re-adding a service that's already on this client's invoice.
function MultiServicePicker({ services, existingServiceIds, onAdd, onClose }) {
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [confirming, setConfirming] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    function handleClick(e) {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [onClose]);

  const filtered = services.filter((s) => (s.name || "").toLowerCase().startsWith(query.toLowerCase()));

  function toggle(id) {
    setSelectedIds((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));
  }

  function handleAddClick() {
    if (selectedIds.length === 0) return;
    const hasDuplicate = selectedIds.some((id) => existingServiceIds.includes(id));
    if (hasDuplicate && !confirming) {
      setConfirming(true);
      return;
    }
    onAdd(selectedIds);
    setSelectedIds([]);
    setConfirming(false);
    onClose();
  }

  return (
    <div
      ref={ref}
      style={{
        position: "absolute",
        top: "calc(100% + 8px)",
        left: 0,
        right: 0,
        background: "#fff",
        border: `1px solid ${C.border}`,
        borderRadius: 10,
        boxShadow: "0 8px 24px rgba(16,27,44,0.16)",
        zIndex: 20,
        overflow: "hidden",
      }}
    >
      {confirming ? (
        <div style={{ padding: 16 }}>
          <p style={{ margin: "0 0 12px", fontSize: 13.5, color: C.navy }}>
            Are you sure you want to add this service again?
          </p>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Btn size="sm" variant="secondary" onClick={() => setConfirming(false)}>Cancel</Btn>
            <Btn size="sm" variant="danger" onClick={handleAddClick}>Confirm</Btn>
          </div>
        </div>
      ) : (
        <>
          <div style={{ padding: 10, borderBottom: `1px solid ${C.border}` }}>
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search services..."
              style={{ width: "100%", border: `1px solid ${C.border}`, borderRadius: 7, padding: "8px 10px", fontSize: 14 }}
            />
          </div>
          <div style={{ maxHeight: 280, overflowY: "auto" }}>
            {filtered.length === 0 && (
              <p style={{ padding: "14px 16px", fontSize: 13, color: "var(--color-text-tertiary)", margin: 0 }}>No services match.</p>
            )}
            {filtered.map((s) => {
              const checked = selectedIds.includes(s.id);
              const alreadyAdded = existingServiceIds.includes(s.id);
              return (
                <label
                  key={s.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "9px 14px",
                    cursor: "pointer",
                    fontSize: 14,
                    background: checked ? "rgba(184,137,60,0.08)" : "transparent",
                  }}
                >
                  <input type="checkbox" checked={checked} onChange={() => toggle(s.id)} style={{ width: 16, height: 16, accentColor: C.brass }} />
                  <span style={{ color: C.navy }}>
                    {s.name || "(unnamed service)"} — ${money(s.defaultAmount)}
                    {alreadyAdded && <span style={{ color: "var(--color-text-tertiary)" }}> (already added)</span>}
                  </span>
                </label>
              );
            })}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", padding: 10, borderTop: `1px solid ${C.border}`, background: C.cream }}>
            <span style={{ fontSize: 12, color: "var(--color-text-secondary)", alignSelf: "center" }}>
              {selectedIds.length} selected
            </span>
            <Btn size="sm" variant="navy" onClick={handleAddClick} disabled={selectedIds.length === 0}>Add selected</Btn>
          </div>
        </>
      )}
    </div>
  );
}

// ---------- Minimal, dependency-free single-page PDF writer ----------
// Builds a valid PDF byte-for-byte using only built-in browser APIs (no external library).
// Supports left/right-aligned text in Helvetica/Helvetica-Bold and simple filled rectangles/lines.
// Page size: US Letter, 612 x 792 points.

function createSimplePdf() {
  const PAGE_W = 612;
  const PAGE_H = 792;
  const ops = [];
  let fillColor = "0 0 0";
  let strokeColor = "0 0 0";

  function esc(s) {
    return String(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  }

  function setFillRGB(r, g, b) {
    fillColor = `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)}`;
  }
  function setStrokeRGB(r, g, b) {
    strokeColor = `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)}`;
  }

  // x, y given with y measured from the TOP of the page (more natural to author with)
  function text(str, x, yFromTop, { size = 10, bold = false, align = "left", color } = {}) {
    if (color) setFillRGB(color[0], color[1], color[2]);
    const font = bold ? "/F2" : "/F1";
    const y = PAGE_H - yFromTop;
    // Approximate text width for alignment (Helvetica average glyph width ~0.5em, bold slightly wider)
    const avgWidth = (bold ? 0.56 : 0.5) * size;
    let drawX = x;
    if (align === "right") drawX = x - str.length * avgWidth;
    else if (align === "center") drawX = x - (str.length * avgWidth) / 2;
    ops.push(`q ${fillColor} rg BT ${font} ${size} Tf ${drawX.toFixed(2)} ${y.toFixed(2)} Td (${esc(str)}) Tj ET Q`);
  }

  function rect(x, yFromTop, w, h, { fill = true, color } = {}) {
    if (color) setFillRGB(color[0], color[1], color[2]);
    const y = PAGE_H - yFromTop - h;
    ops.push(`q ${fillColor} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f Q`);
  }

  function line(x1, y1FromTop, x2, y2FromTop, { width = 1, color } = {}) {
    if (color) setStrokeRGB(color[0], color[1], color[2]);
    const y1 = PAGE_H - y1FromTop;
    const y2 = PAGE_H - y2FromTop;
    ops.push(`q ${strokeColor} RG ${width} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`);
  }

  // Wrap text to fit within maxWidth (points), returns array of lines
  function wrapText(str, maxWidth, size = 10, bold = false) {
    const avgWidth = (bold ? 0.56 : 0.5) * size;
    const maxChars = Math.max(4, Math.floor(maxWidth / avgWidth));
    const words = String(str).split(" ");
    const lines = [];
    let current = "";
    words.forEach((word) => {
      const candidate = current ? current + " " + word : word;
      if (candidate.length > maxChars && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    });
    if (current) lines.push(current);
    return lines.length ? lines : [""];
  }

  function build() {
    const content = ops.join("\n");
    const contentBytes = content;
    const objects = [];
    objects.push("<< /Type /Catalog /Pages 2 0 R >>");
    objects.push("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`
    );
    objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
    objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
    objects.push(`<< /Length ${contentBytes.length} >>\nstream\n${contentBytes}\nendstream`);

    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    objects.forEach((obj, idx) => {
      offsets.push(pdf.length);
      pdf += `${idx + 1} 0 obj\n${obj}\nendobj\n`;
    });
    const xrefOffset = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    return pdf;
  }

  return { text, rect, line, wrapText, build, PAGE_W, PAGE_H };
}

// ---------- Minimal, dependency-free ZIP file builder ----------
// Builds a valid (uncompressed/"stored") ZIP archive using only built-in browser APIs.
// Good enough for bundling a handful of small PDFs into one downloadable file.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const dosTime =
    ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((date.getFullYear() - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0xf) << 5) | (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function buildZipBlob(files) {
  // files: [{ name: string, data: Uint8Array }]
  const encoder = new TextEncoder();
  const { dosTime, dosDate } = dosDateTime(new Date());
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  files.forEach((file) => {
    const nameBytes = encoder.encode(file.name);
    const data = file.data;
    const crc = crc32(data);
    const size = data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // local file header signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0, true); // flags
    lv.setUint16(8, 0, true); // compression: stored
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true); // compressed size
    lv.setUint32(22, size, true); // uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // central directory signature
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0, true); // flags
    cv.setUint16(10, 0, true); // compression: stored
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra length
    cv.setUint16(32, 0, true); // comment length
    cv.setUint16(34, 0, true); // disk number start
    cv.setUint16(36, 0, true); // internal attrs
    cv.setUint32(38, 0, true); // external attrs
    cv.setUint32(42, offset, true); // offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);

    offset += localHeader.length + data.length;
  });

  const centralStart = offset;
  let centralSize = 0;
  centralParts.forEach((p) => (centralSize += p.length));

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // end of central dir signature
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, centralStart, true);
  ev.setUint16(20, 0, true); // comment length

  const allParts = [...localParts, ...centralParts, eocd];
  return new Blob(allParts, { type: "application/zip" });
}

function buildInvoicePdfBlob(business, client, lines, invoiceNumber, invoiceDateStr, notes) {
  const pdf = createSimplePdf();
  const margin = 56;
  const navy = [27, 42, 65];
  const brass = [184, 137, 60];
  const gray = [90, 90, 90];
  const lightGray = [120, 120, 120];
  const darkText = [40, 40, 40];

  const startDate = new Date(invoiceDateStr + "T00:00:00");
  const dueDate = new Date(startDate);
  dueDate.setMonth(dueDate.getMonth() + 1);

  let y = margin;

  // ---- Business info (top) ----
  pdf.text(business.name || "Your business name", margin, y + 10, { size: 14, bold: true, color: navy });
  let by = y + 26;
  const businessLines = [];
  if (business.address) businessLines.push(...business.address.split("\n").filter(Boolean));
  if (business.email) businessLines.push(business.email);
  if (business.phone) businessLines.push(business.phone);
  businessLines.forEach((line) => {
    pdf.text(line, margin, by, { size: 9.5, color: gray });
    by += 13;
  });

  pdf.text("INVOICE", pdf.PAGE_W - margin, y + 16, { size: 22, bold: true, align: "right", color: navy });

  y = Math.max(by, y + 36) + 14;
  pdf.line(margin, y, pdf.PAGE_W - margin, y, { width: 1.5, color: brass });
  y += 22;

  // ---- Billed to (left) + Invoice details (right) ----
  const billToTop = y;
  pdf.text("BILL TO", margin, y, { size: 9, bold: true, color: lightGray });
  y += 15;
  pdf.text(client.name || "Client name", margin, y, { size: 12, bold: true, color: navy });
  y += 14;
  const clientAddrLines = (client.address || "").split("\n").filter(Boolean);
  clientAddrLines.forEach((line) => {
    pdf.text(line, margin, y, { size: 9.5, color: gray });
    y += 12;
  });

  let dy = billToTop;
  const detailX = pdf.PAGE_W - margin;
  pdf.text("INVOICE DETAILS", detailX, dy, { size: 9, bold: true, align: "right", color: lightGray });
  dy += 15;
  pdf.text(`Invoice #: ${String(invoiceNumber).padStart(4, "0")}`, detailX, dy, { size: 9.5, align: "right", color: darkText });
  dy += 13;
  pdf.text(`Invoice date: ${startDate.toLocaleDateString()}`, detailX, dy, { size: 9.5, align: "right", color: darkText });
  dy += 13;
  pdf.text(`Due date: ${dueDate.toLocaleDateString()}`, detailX, dy, { size: 9.5, align: "right", color: darkText });
  dy += 13;

  y = Math.max(y, dy) + 20;

  // ---- Service table ----
  const tableX = margin;
  const tableW = pdf.PAGE_W - margin * 2;
  const priceColX = pdf.PAGE_W - margin - 8;
  const numColW = 22;
  const serviceColW = 160;
  const priceColW = 70;
  const descColW = tableW - numColW - serviceColW - priceColW;
  const numColX = tableX;
  const serviceColX = tableX + numColW;
  const descColX = serviceColX + serviceColW;
  const serviceMaxWidth = serviceColW - 16;
  const descMaxWidth = descColW - 16;

  pdf.rect(tableX, y, tableW, 22, { color: navy });
  pdf.text("#", numColX + 8, y + 15, { size: 9.5, bold: true, color: [255, 255, 255] });
  pdf.text("SERVICE", serviceColX + 8, y + 15, { size: 9.5, bold: true, color: [255, 255, 255] });
  pdf.text("DESCRIPTION", descColX + 8, y + 15, { size: 9.5, bold: true, color: [255, 255, 255] });
  pdf.text("PRICE", priceColX, y + 15, { size: 9.5, bold: true, align: "right", color: [255, 255, 255] });
  y += 22;

  const rows = lines.length ? lines : [{ description: "(no services selected)", serviceDescription: "", quantity: 1, amount: 0 }];
  const taxRate = (Number(business.taxRate) || 0) / 100;
  rows.forEach((line, idx) => {
    const qty = Number(line.quantity) || 1;
    const baseDesc = line.description || "(unnamed service)";
    let desc = qty > 1 ? `${baseDesc} (x${qty})` : baseDesc;
    if (line.taxed) desc += "  *";
    const wrapped = pdf.wrapText(desc, serviceMaxWidth, 9.5, false);
    const descWrapped = pdf.wrapText(line.serviceDescription || "", descMaxWidth, 8.5, false);
    const rowH = Math.max(22, Math.max(wrapped.length, descWrapped.length) * 12 + 8);

    if (idx % 2 === 1) {
      pdf.rect(tableX, y, tableW, rowH, { color: [250, 247, 241] });
    }
    pdf.text(String(idx + 1), numColX + 8, y + 15, { size: 9.5, color: darkText });
    wrapped.forEach((ln, lidx) => {
      pdf.text(ln, serviceColX + 8, y + 15 + lidx * 12, { size: 9.5, color: darkText });
    });
    descWrapped.forEach((ln, lidx) => {
      pdf.text(ln, descColX + 8, y + 15 + lidx * 12, { size: 8.5, color: gray });
    });
    const amount = lineTotal(line);
    pdf.text(`$${money(amount)}`, priceColX, y + 15, { size: 9.5, align: "right", color: darkText });
    y += rowH;
  });

  y += 6;
  pdf.line(margin, y, pdf.PAGE_W - margin, y, { width: 1, color: [220, 220, 220] });
  y += 22;

  // ---- Subtotal / Tax / Total ----
  const subtotal = rows.reduce((sum, ln) => sum + lineTotal(ln), 0);
  const taxAmount = rows.reduce((sum, ln) => sum + (ln.taxed ? lineTotal(ln) * taxRate : 0), 0);
  const grandTotal = subtotal + taxAmount;

  pdf.text("Subtotal", margin, y, { size: 10, color: gray });
  pdf.text(`$${money(subtotal)}`, pdf.PAGE_W - margin, y, { size: 10, align: "right", color: darkText });
  y += 16;

  if (taxAmount > 0) {
    pdf.text(`Tax (${business.taxRate}%)`, margin, y, { size: 10, color: gray });
    pdf.text(`$${money(taxAmount)}`, pdf.PAGE_W - margin, y, { size: 10, align: "right", color: darkText });
    y += 16;
  }

  y += 6;
  pdf.line(margin, y, pdf.PAGE_W - margin, y, { width: 1, color: [220, 220, 220] });
  y += 20;

  pdf.text("TOTAL DUE", margin, y, { size: 13, bold: true, color: navy });
  pdf.text(`$${money(grandTotal)}`, pdf.PAGE_W - margin, y, { size: 13, bold: true, align: "right", color: brass });

  y += 22;
  if (taxAmount > 0) {
    pdf.text("* tax applied", margin, y, { size: 8, color: lightGray });
    y += 14;
  }
  if (business.paymentTerms) {
    pdf.text(business.paymentTerms, margin, y, { size: 9, color: lightGray });
    y += 14;
  }

  if (notes && notes.trim()) {
    // Bottom-align this section: lay out all its lines first to measure the block's
    // height, then position it flush with the bottom margin instead of right after
    // the content above (falling back to right after the content if the notes are
    // long enough that bottom-aligning would overlap it).
    const wrappedParagraphs = notes.trim().split("\n").map((paragraph) => pdf.wrapText(paragraph, pdf.PAGE_W - margin * 2, 9.5, false));
    const totalLines = wrappedParagraphs.reduce((sum, w) => sum + w.length, 0);

    const bottomMarginY = pdf.PAGE_H - margin;
    const firstLineY = bottomMarginY - (totalLines - 1) * 13;
    const headingY = firstLineY - 16;
    let dividerY = headingY - 20;
    dividerY = Math.max(dividerY, y + 12);

    pdf.line(margin, dividerY, pdf.PAGE_W - margin, dividerY, { width: 1, color: [220, 220, 220] });
    pdf.text("Notes to customer:", margin, dividerY + 20, { size: 11, bold: true, color: navy });
    let ly = dividerY + 20 + 16;
    wrappedParagraphs.forEach((wrapped) => {
      wrapped.forEach((ln) => {
        pdf.text(ln, margin, ly, { size: 9.5, color: darkText });
        ly += 13;
      });
    });
  }

  const pdfString = pdf.build();
  return new Blob([pdfString], { type: "application/pdf" });
}
export default function InvoiceGenerator() {
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState("business");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [servicePickerFor, setServicePickerFor] = useState(null);

  const [business, setBusiness] = useState({
    name: "",
    address: "",
    email: "",
    phone: "",
    logoDataUrl: "",
    paymentTerms: "Due within 15 days",
    nextInvoiceNumber: 1,
    highestInvoiceNumberUsed: 0,
    taxRate: 10.98,
  });

  const [invoiceNumberWarning, setInvoiceNumberWarning] = useState("");
  const [backupMessage, setBackupMessage] = useState(null);

  const [clients, setClients] = useState([]);
  const [services, setServices] = useState([]);
  const [clientImportMessage, setClientImportMessage] = useState(null);
  const [pendingClientImport, setPendingClientImport] = useState(null);
  const [serviceImportMessage, setServiceImportMessage] = useState(null);
  const [pendingServiceImport, setPendingServiceImport] = useState(null);

  const [selectedClientIds, setSelectedClientIds] = useState([]);
  const [clientLines, setClientLines] = useState({});
  const [clientNotes, setClientNotes] = useState({});
  const [removeConfirmFor, setRemoveConfirmFor] = useState(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [invoiceHistory, setInvoiceHistory] = useState([]);
  const [selectedHistoryIds, setSelectedHistoryIds] = useState([]);
  const [pendingReuse, setPendingReuse] = useState(null);
  const [expandedMonths, setExpandedMonths] = useState({});

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef(null);
  const importInputRef = useRef(null);
  const clientCsvInputRef = useRef(null);
  const serviceCsvInputRef = useRef(null);
  const saveTimeout = useRef(null);
  const draftSaveTimeout = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const value = localStorage.getItem(STORAGE_KEY);
        if (value) {
          const parsed = JSON.parse(value);
          if (parsed.business) setBusiness((b) => ({ ...b, ...parsed.business }));
          if (parsed.clients && parsed.clients.length) setClients(parsed.clients);
          if (parsed.services && parsed.services.length) setServices(parsed.services);
          if (parsed.invoiceHistory && parsed.invoiceHistory.length) setInvoiceHistory(parsed.invoiceHistory);
        }
        const draftValue = localStorage.getItem(DRAFT_STORAGE_KEY);
        if (draftValue) {
          const draft = JSON.parse(draftValue);
          if (draft.selectedClientIds && draft.selectedClientIds.length) setSelectedClientIds(draft.selectedClientIds);
          if (draft.clientLines) setClientLines(draft.clientLines);
          if (draft.clientNotes) setClientNotes(draft.clientNotes);
          if (draft.invoiceDate) setInvoiceDate(draft.invoiceDate);
        }
      } catch (e) {
        // no saved data yet
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    setSaving(true);
    if (saveTimeout.current) clearTimeout(saveTimeout.current);
    saveTimeout.current = setTimeout(async () => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ business, clients, services, invoiceHistory }));
        setSavedNote("Saved");
        setTimeout(() => setSavedNote(""), 1500);
      } catch (e) {
        // ignore transient save errors
      } finally {
        setSaving(false);
      }
    }, 600);
    return () => clearTimeout(saveTimeout.current);
  }, [business, clients, services, invoiceHistory, loaded]);

  // Auto-saves the in-progress invoice batch (selected clients, their line items, and notes)
  // so it survives a closed tab or reload. Cleared once those invoices are actually
  // generated (see generateAll), since at that point the work is complete and in history.
  useEffect(() => {
    if (!loaded) return;
    setSaving(true);
    if (draftSaveTimeout.current) clearTimeout(draftSaveTimeout.current);
    draftSaveTimeout.current = setTimeout(async () => {
      try {
        if (selectedClientIds.length > 0) {
          const relevantLines = {};
          const relevantNotes = {};
          selectedClientIds.forEach((id) => {
            if (clientLines[id]) relevantLines[id] = clientLines[id];
            if (clientNotes[id]) relevantNotes[id] = clientNotes[id];
          });
          localStorage.setItem(
            DRAFT_STORAGE_KEY,
            JSON.stringify({ selectedClientIds, clientLines: relevantLines, clientNotes: relevantNotes, invoiceDate })
          );
        } else {
          localStorage.removeItem(DRAFT_STORAGE_KEY);
        }
        setSavedNote("Saved");
        setTimeout(() => setSavedNote(""), 1500);
      } catch (e) {
        // ignore transient save errors
      } finally {
        setSaving(false);
      }
    }, 600);
    return () => clearTimeout(draftSaveTimeout.current);
  }, [selectedClientIds, clientLines, clientNotes, invoiceDate, loaded]);

  function updateBusiness(field, value) {
    setBusiness((b) => ({ ...b, [field]: value }));
  }

  function handleLogoUpload(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => updateBusiness("logoDataUrl", reader.result);
    reader.readAsDataURL(file);
  }

  function exportBackup() {
    const payload = {
      type: "noble-house-invoice-app-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      business,
      clients,
      services,
    };
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const blobUrl = URL.createObjectURL(blob);
    const dateLabel = new Date().toISOString().slice(0, 10);
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = `invoice_app_backup_${dateLabel}.json`;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
    setBackupMessage({ type: "success", text: "Backup downloaded. Keep this file somewhere safe (email, cloud drive, etc.)." });
  }

  function handleImportFile(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (parsed.type !== "noble-house-invoice-app-backup") {
          setBackupMessage({ type: "error", text: "This doesn't look like a backup file from this app." });
          return;
        }
        if (parsed.business) setBusiness((b) => ({ ...b, ...parsed.business }));
        if (parsed.clients && parsed.clients.length) setClients(parsed.clients);
        if (parsed.services && parsed.services.length) setServices(parsed.services);
        setBackupMessage({
          type: "success",
          text: `Restored backup from ${parsed.exportedAt ? new Date(parsed.exportedAt).toLocaleString() : "an unknown date"}.`,
        });
      } catch (err) {
        setBackupMessage({ type: "error", text: "Couldn't read that file. Make sure it's a backup .json file exported from this app." });
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function addClient() {
    setClients((hs) => [...hs, { id: uid(), name: "", address: "" }]);
  }
  function updateClient(id, field, value) {
    setClients((hs) => hs.map((h) => (h.id === id ? { ...h, [field]: value } : h)));
  }
  function removeClient(id) {
    setClients((hs) => hs.filter((h) => h.id !== id));
    setSelectedClientIds((ids) => ids.filter((i) => i !== id));
    setClientLines((lines) => {
      const copy = { ...lines };
      delete copy[id];
      return copy;
    });
    setClientNotes((notes) => {
      const copy = { ...notes };
      delete copy[id];
      return copy;
    });
  }

  function applyClientImport(newRows, duplicateRows, mode) {
    setClients((cs) => {
      let updated = cs;
      if (mode === "replace" && duplicateRows.length > 0) {
        updated = updated.map((c) => {
          const match = duplicateRows.find((row) => row.name.trim().toLowerCase() === c.name.trim().toLowerCase());
          return match ? { ...c, name: match.name, address: match.address, email: match.email } : c;
        });
      }
      return [...updated, ...newRows.map((row) => ({ id: uid(), ...row }))];
    });
  }

  async function handleClientCsvFile(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setClientImportMessage(null);
    setPendingClientImport(null);
    e.target.value = "";
    try {
      const parsedFile = await readImportFile(file);
      const imported = mapClientRows(parsedFile);
      const { newRows, duplicates } = detectImportDuplicates(imported, clients);
      if (duplicates.length > 0) {
        setPendingClientImport({ newRows, duplicates });
      } else {
        applyClientImport(newRows, [], "skip");
        setClientImportMessage({ type: "success", text: `Imported ${newRows.length} client${newRows.length === 1 ? "" : "s"}.` });
      }
    } catch (err) {
      setClientImportMessage({ type: "error", text: err && err.message ? err.message : "Couldn't read that file. Make sure it's a valid CSV or Excel file." });
    }
  }

  function resolveClientImportDuplicates(mode) {
    if (!pendingClientImport) return;
    if (mode !== "cancel") {
      applyClientImport(pendingClientImport.newRows, pendingClientImport.duplicates, mode);
      setClientImportMessage({
        type: "success",
        text: `Imported ${pendingClientImport.newRows.length} new client${pendingClientImport.newRows.length === 1 ? "" : "s"}; ${mode === "replace" ? "replaced" : "skipped"} ${pendingClientImport.duplicates.length} duplicate${pendingClientImport.duplicates.length === 1 ? "" : "s"}.`,
      });
    }
    setPendingClientImport(null);
  }

  function addService() {
    setServices((ss) => [...ss, { id: uid(), name: "", description: "", defaultAmount: 0 }]);
  }
  function updateService(id, field, value) {
    setServices((ss) => ss.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  }
  function removeService(id) {
    setServices((ss) => ss.filter((s) => s.id !== id));
  }

  function applyServiceImport(newRows, duplicateRows, mode) {
    setServices((ss) => {
      let updated = ss;
      if (mode === "replace" && duplicateRows.length > 0) {
        updated = updated.map((s) => {
          const match = duplicateRows.find((row) => row.name.trim().toLowerCase() === s.name.trim().toLowerCase());
          return match ? { ...s, name: match.name, description: match.description, defaultAmount: match.defaultAmount } : s;
        });
      }
      return [...updated, ...newRows.map((row) => ({ id: uid(), ...row }))];
    });
  }

  async function handleServiceCsvFile(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setServiceImportMessage(null);
    setPendingServiceImport(null);
    e.target.value = "";
    try {
      const parsedFile = await readImportFile(file);
      const imported = mapServiceRows(parsedFile);
      const { newRows, duplicates } = detectImportDuplicates(imported, services);
      if (duplicates.length > 0) {
        setPendingServiceImport({ newRows, duplicates });
      } else {
        applyServiceImport(newRows, [], "skip");
        setServiceImportMessage({ type: "success", text: `Imported ${newRows.length} service${newRows.length === 1 ? "" : "s"}.` });
      }
    } catch (err) {
      setServiceImportMessage({ type: "error", text: err && err.message ? err.message : "Couldn't read that file. Make sure it's a valid CSV or Excel file." });
    }
  }

  function resolveServiceImportDuplicates(mode) {
    if (!pendingServiceImport) return;
    if (mode !== "cancel") {
      applyServiceImport(pendingServiceImport.newRows, pendingServiceImport.duplicates, mode);
      setServiceImportMessage({
        type: "success",
        text: `Imported ${pendingServiceImport.newRows.length} new service${pendingServiceImport.newRows.length === 1 ? "" : "s"}; ${mode === "replace" ? "replaced" : "skipped"} ${pendingServiceImport.duplicates.length} duplicate${pendingServiceImport.duplicates.length === 1 ? "" : "s"}.`,
      });
    }
    setPendingServiceImport(null);
  }

  function toggleClientSelected(id) {
    setSelectedClientIds((ids) => {
      if (ids.includes(id)) {
        return ids.filter((i) => i !== id);
      }
      setClientLines((lines) => (lines[id] ? lines : { ...lines, [id]: [] }));
      return [...ids, id];
    });
  }

  function selectAllClients() {
    setSelectedClientIds(clients.map((c) => c.id));
    setClientLines((lines) => {
      const updated = { ...lines };
      clients.forEach((c) => {
        if (!updated[c.id]) updated[c.id] = [];
      });
      return updated;
    });
  }

  function removeSelectedClient(id) {
    setSelectedClientIds((ids) => ids.filter((i) => i !== id));
  }

  function addServicesToClient(clientId, serviceIds) {
    const toAdd = serviceIds.map((id) => services.find((s) => s.id === id)).filter(Boolean);
    if (toAdd.length === 0) return;
    setClientLines((lines) => {
      const current = lines[clientId] || [];
      const newLines = toAdd.map((service) => ({
        lineId: uid(),
        serviceId: service.id,
        description: service.name,
        serviceDescription: service.description || "",
        quantity: 1,
        amount: Number(service.defaultAmount) || 0,
        taxed: false,
      }));
      return { ...lines, [clientId]: [...current, ...newLines] };
    });
  }

  function addServiceToAllSelected(serviceId) {
    const service = services.find((s) => s.id === serviceId);
    if (!service) return;
    setClientLines((lines) => {
      const updated = { ...lines };
      selectedClientIds.forEach((clientId) => {
        const current = updated[clientId] || [];
        updated[clientId] = [
          ...current,
          {
            lineId: uid(),
            serviceId: service.id,
            description: service.name,
            serviceDescription: service.description || "",
            quantity: 1,
            amount: Number(service.defaultAmount) || 0,
            taxed: false,
          },
        ];
      });
      return updated;
    });
  }

  function updateClientLine(clientId, lineId, field, value) {
    setClientLines((lines) => ({
      ...lines,
      [clientId]: (lines[clientId] || []).map((ln) =>
        ln.lineId === lineId ? { ...ln, [field]: value } : ln
      ),
    }));
  }

  function removeClientLine(clientId, lineId) {
    setClientLines((lines) => ({
      ...lines,
      [clientId]: (lines[clientId] || []).filter((ln) => ln.lineId !== lineId),
    }));
  }

  function updateClientNote(clientId, value) {
    setClientNotes((notes) => ({ ...notes, [clientId]: value }));
  }

  function clientTotal(clientId) {
    return (clientLines[clientId] || []).reduce((sum, ln) => sum + lineTotal(ln), 0);
  }

  function clientTaxTotal(clientId) {
    const rate = (Number(business.taxRate) || 0) / 100;
    return (clientLines[clientId] || []).reduce((sum, ln) => sum + (ln.taxed ? lineTotal(ln) * rate : 0), 0);
  }

  function clientGrandTotal(clientId) {
    return clientTotal(clientId) + clientTaxTotal(clientId);
  }

  function getClient(id) {
    return clients.find((h) => h.id === id);
  }

  const batchTotal = selectedClientIds.reduce((sum, id) => sum + clientGrandTotal(id), 0);

  // Previews which invoice number each selected client will receive, in the exact order
  // generateAll() assigns them (selectedClientIds order, skipping any client that no longer
  // resolves), so the preview always matches what actually gets generated.
  const upcomingInvoiceNumbers = {};
  selectedClientIds
    .map((id) => getClient(id))
    .filter(Boolean)
    .forEach((c, i) => {
      upcomingInvoiceNumbers[c.id] = (business.nextInvoiceNumber || 1) + i;
    });

  async function generateAll() {
    setError("");
    const toGenerate = selectedClientIds.map((id) => getClient(id)).filter(Boolean);
    if (toGenerate.length === 0) {
      setError("Select at least one client before generating invoices.");
      return;
    }
    const missingName = toGenerate.find((h) => !h.name.trim());
    if (missingName) {
      setError("One of the selected clients is missing a name. Check your client roster in settings.");
      return;
    }
    setGenerating(true);
    try {
      let num = business.nextInvoiceNumber || 1;
      const pdfFiles = [];
      const historyRecords = [];
      const taxRate = (Number(business.taxRate) || 0) / 100;
      const dueDateObj = new Date(invoiceDate + "T00:00:00");
      dueDateObj.setMonth(dueDateObj.getMonth() + 1);
      const dueDateStr = dueDateObj.toISOString().slice(0, 10);

      for (const client of toGenerate) {
        const lines = clientLines[client.id] || [];
        const notes = clientNotes[client.id] || "";
        const blob = buildInvoicePdfBlob(business, client, lines, num, invoiceDate, notes);
        const arrayBuffer = await blob.arrayBuffer();
        const safeName = (client.name || "client").replace(/[^a-z0-9]+/gi, "_").toLowerCase();
        pdfFiles.push({
          name: `invoice_${String(num).padStart(4, "0")}_${safeName}.pdf`,
          data: new Uint8Array(arrayBuffer),
        });

        const subtotal = lines.reduce((sum, ln) => sum + lineTotal(ln), 0);
        const taxAmount = lines.reduce((sum, ln) => sum + (ln.taxed ? lineTotal(ln) * taxRate : 0), 0);
        historyRecords.push({
          id: uid(),
          invoiceNumber: num,
          invoiceDate,
          dueDate: dueDateStr,
          clientId: client.id,
          clientName: client.name,
          clientAddress: client.address,
          lines: lines.map((ln) => ({
            serviceId: ln.serviceId || null,
            description: ln.description,
            serviceDescription: ln.serviceDescription || "",
            quantity: ln.quantity,
            amount: ln.amount,
            taxed: !!ln.taxed,
          })),
          notes,
          subtotal,
          tax: taxAmount,
          total: subtotal + taxAmount,
          generatedAt: new Date().toISOString(),
        });

        num += 1;
      }

      setInvoiceHistory((h) => [...h, ...historyRecords]);
      // Cancel any in-flight debounced draft save so it can't resurrect the just-completed
      // batch after we clear it below.
      if (draftSaveTimeout.current) clearTimeout(draftSaveTimeout.current);
      localStorage.removeItem(DRAFT_STORAGE_KEY);

      const monthLabel = new Date(invoiceDate + "T00:00:00")
        .toLocaleDateString(undefined, { year: "numeric", month: "short" })
        .replace(/\s+/g, "_");

      let downloadBlob;
      let downloadName;
      if (pdfFiles.length === 1) {
        downloadBlob = new Blob([pdfFiles[0].data], { type: "application/pdf" });
        downloadName = pdfFiles[0].name;
      } else {
        downloadBlob = buildZipBlob(pdfFiles);
        downloadName = `Invoices_${monthLabel}.zip`;
      }

      const blobUrl = URL.createObjectURL(downloadBlob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = downloadName;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);

      setBusiness((b) => ({
        ...b,
        nextInvoiceNumber: num,
        highestInvoiceNumberUsed: Math.max(b.highestInvoiceNumberUsed || 0, num - 1),
      }));
    } catch (e) {
      setError(e && e.message ? e.message : "Something went wrong generating the invoices. Please try again.");
    } finally {
      setGenerating(false);
    }
  }

  function clearMonthlySelections() {
    setSelectedClientIds([]);
    setClientLines({});
    setClientNotes({});
  }

  function toggleHistorySelected(id) {
    setSelectedHistoryIds((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));
  }

  function toggleMonthExpanded(key) {
    setExpandedMonths((m) => ({ ...m, [key]: !m[key] }));
  }

  // Matches each selected history record to a client (existing roster entry by id, or by
  // name, or a freshly-created one if neither matches) and groups their line items/notes
  // per client, combining multiple selected invoices for the same client together.
  function resolveClientsForReuse(selected) {
    let rosterSnapshot = clients;
    const newClients = [];
    const byClient = new Map();

    selected.forEach((inv) => {
      let clientId = inv.clientId && rosterSnapshot.some((c) => c.id === inv.clientId) ? inv.clientId : null;
      if (!clientId) {
        const match = rosterSnapshot.find((c) => c.name === inv.clientName);
        if (match) {
          clientId = match.id;
        } else {
          const newClient = { id: uid(), name: inv.clientName || "", address: inv.clientAddress || "" };
          newClients.push(newClient);
          rosterSnapshot = [...rosterSnapshot, newClient];
          clientId = newClient.id;
        }
      }
      if (!byClient.has(clientId)) byClient.set(clientId, { lines: [], notesList: [] });
      const entry = byClient.get(clientId);
      (inv.lines || []).forEach((ln) => {
        entry.lines.push({
          lineId: uid(),
          serviceId: ln.serviceId || null,
          description: ln.description,
          serviceDescription: ln.serviceDescription || "",
          quantity: ln.quantity,
          amount: ln.amount,
          taxed: !!ln.taxed,
        });
      });
      if (inv.notes) entry.notesList.push(inv.notes);
    });

    return { byClient, newClients };
  }

  // Applies a resolved reuse: for each client, this REPLACES whatever is currently on the
  // generation page (line items and notes) with the reused invoice's data, rather than
  // merging. Invoice date resets to today; invoice numbers are assigned fresh at generation.
  function applyReuse(byClient, newClients) {
    if (newClients.length > 0) {
      setClients((cs) => [...cs, ...newClients]);
    }

    setSelectedClientIds((ids) => {
      const merged = new Set(ids);
      byClient.forEach((_entry, clientId) => merged.add(clientId));
      return Array.from(merged);
    });

    setClientLines((lines) => {
      const updated = { ...lines };
      byClient.forEach((entry, clientId) => {
        updated[clientId] = entry.lines;
      });
      return updated;
    });

    setClientNotes((notes) => {
      const updated = { ...notes };
      byClient.forEach((entry, clientId) => {
        updated[clientId] = entry.notesList.join("\n");
      });
      return updated;
    });

    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setSelectedHistoryIds([]);
    setPendingReuse(null);
    setShowSettings(false);
  }

  // Loads one or more past invoices back into the current batch as fresh, fully-editable
  // entries. If any of the resolved clients already have an in-progress invoice on the
  // generation page, asks for inline confirmation before replacing it; otherwise applies
  // immediately.
  function reuseSelectedHistory() {
    const selected = invoiceHistory.filter((inv) => selectedHistoryIds.includes(inv.id));
    if (selected.length === 0) return;

    const { byClient, newClients } = resolveClientsForReuse(selected);
    const hasConflict = Array.from(byClient.keys()).some((clientId) => selectedClientIds.includes(clientId));

    if (hasConflict) {
      setPendingReuse({ byClient, newClients });
    } else {
      applyReuse(byClient, newClients);
    }
  }

  const inputStyle = { width: "100%" };

  return (
    <div style={{ maxWidth: 800, margin: "0 auto", fontFamily: "var(--font-sans)", paddingBottom: 64 }}>
      <div
        style={{
          background: `linear-gradient(135deg, ${C.navy}, ${C.navyDeep})`,
          borderRadius: 14,
          padding: "1.5rem 1.75rem",
          marginBottom: "1.5rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div>
          {business.name && (
            <p style={{ margin: 0, fontSize: 11, letterSpacing: "0.06em", color: C.brassLight, textTransform: "uppercase" }}>
              {business.name}
            </p>
          )}
          <h1 style={{ margin: business.name ? "4px 0 0" : 0, color: "#fff", fontWeight: 500 }}>Invoice generator</h1>
        </div>
        <span style={{ fontSize: 12, color: C.brassLight, minHeight: 16 }}>
          {saving ? "Saving..." : savedNote}
        </span>
      </div>

      <div style={{ marginBottom: "1.5rem" }}>
        <Btn variant="secondary" icon={showSettings ? "chevron-up" : "settings"} onClick={() => setShowSettings((s) => !s)}>
          {showSettings ? "Hide settings" : "Settings"}
        </Btn>
      </div>

      {showSettings && (
        <section
          style={{
            background: "#fff",
            border: `1px solid ${C.border}`,
            borderRadius: 14,
            marginBottom: "1.5rem",
            overflow: "hidden",
            boxShadow: "0 1px 3px rgba(16,27,44,0.06)",
          }}
        >
          <div style={{ display: "flex", borderBottom: `1px solid ${C.border}`, padding: "0 1.25rem", gap: 4 }}>
            {[
              ["business", "Your business"],
              ["clients", `Client roster (${clients.length})`],
              ["services", `Services (${services.length})`],
              ["history", `History (${invoiceHistory.length})`],
              ["backup", "Backup"],
            ].map(([key, label]) => (
              <button
                key={key}
                onClick={() => setSettingsTab(key)}
                style={{
                  padding: "12px 14px",
                  fontSize: 13,
                  fontWeight: 500,
                  border: "none",
                  borderBottom: settingsTab === key ? `2px solid ${C.brass}` : "2px solid transparent",
                  background: "transparent",
                  color: settingsTab === key ? C.navy : "var(--color-text-secondary)",
                  borderRadius: 0,
                  cursor: "pointer",
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ padding: "1.25rem" }}>
            {settingsTab === "business" && (
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 12 }}>
                <div>
                  <label style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>Business name</label>
                  <input style={inputStyle} value={business.name} onChange={(e) => updateBusiness("name", e.target.value)} placeholder="Your business name" />
                </div>
                <div>
                  <label style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>Email</label>
                  <input style={inputStyle} value={business.email} onChange={(e) => updateBusiness("email", e.target.value)} placeholder="you@business.com" />
                </div>
                <div>
                  <label style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>Phone</label>
                  <input style={inputStyle} value={business.phone} onChange={(e) => updateBusiness("phone", e.target.value)} placeholder="(555) 123-4567" />
                </div>
                <div>
                  <label style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>Logo (optional)</label>
                  <input ref={fileInputRef} type="file" accept="image/png,image/jpeg" onChange={handleLogoUpload} style={inputStyle} />
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <label style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>Address</label>
                  <textarea style={{ ...inputStyle, minHeight: 50 }} value={business.address} onChange={(e) => updateBusiness("address", e.target.value)} placeholder={"123 Main St\nCity, State ZIP"} />
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <label style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>Payment terms (shown on every invoice)</label>
                  <input style={inputStyle} value={business.paymentTerms} onChange={(e) => updateBusiness("paymentTerms", e.target.value)} placeholder="Due within 15 days" />
                </div>
                <div>
                  <label style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>Default tax rate (%)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    style={inputStyle}
                    value={business.taxRate}
                    onChange={(e) => updateBusiness("taxRate", e.target.value)}
                    placeholder="10.98"
                  />
                </div>
                <div>
                  <label style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>Next invoice number</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    style={inputStyle}
                    value={business.nextInvoiceNumber}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 1;
                      updateBusiness("nextInvoiceNumber", val);
                      if (val <= (business.highestInvoiceNumberUsed || 0)) {
                        setInvoiceNumberWarning(
                          `Heads up: invoice #${String(val).padStart(4, "0")} may already have been used (highest used so far: #${String(business.highestInvoiceNumberUsed).padStart(4, "0")}). Double-check before sending to avoid a duplicate.`
                        );
                      } else {
                        setInvoiceNumberWarning("");
                      }
                    }}
                  />
                  {invoiceNumberWarning && (
                    <p style={{ fontSize: 12, color: "#B3261E", marginTop: 4 }}>{invoiceNumberWarning}</p>
                  )}
                </div>
                {business.logoDataUrl && (
                  <div style={{ gridColumn: "1 / -1", marginTop: 4, display: "flex", alignItems: "center", gap: 10 }}>
                    <img src={business.logoDataUrl} alt="Business logo preview" style={{ height: 36, maxWidth: 140, objectFit: "contain" }} />
                    <Btn size="sm" variant="ghost" onClick={() => updateBusiness("logoDataUrl", "")}>Remove logo</Btn>
                  </div>
                )}
              </div>
            )}

            {settingsTab === "clients" && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, gap: 8, flexWrap: "wrap" }}>
                  <Btn
                    size="sm"
                    variant="secondary"
                    icon="building-skyscraper"
                    onClick={() => clientCsvInputRef.current && clientCsvInputRef.current.click()}
                  >
                    Import from CSV/Excel
                  </Btn>
                  <Btn size="sm" variant="secondary" icon="plus" onClick={addClient}>Add client</Btn>
                  <input
                    ref={clientCsvInputRef}
                    type="file"
                    accept=".csv,text/csv,.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={handleClientCsvFile}
                    style={{ display: "none" }}
                  />
                </div>
                <p style={{ fontSize: 12, color: "var(--color-text-tertiary)", margin: "0 0 12px" }}>
                  Accepts CSV or Excel (.xlsx) files. Required columns: <strong>name</strong>, <strong>address</strong>. Optional: <strong>email</strong>.
                </p>

                {clientImportMessage && (
                  <div
                    style={{
                      background: clientImportMessage.type === "error" ? "#FDECEC" : "#EAF4EE",
                      border: `1px solid ${clientImportMessage.type === "error" ? "rgba(179,38,30,0.3)" : "rgba(60,122,110,0.3)"}`,
                      color: clientImportMessage.type === "error" ? "#B3261E" : "#2E5F55",
                      borderRadius: 10,
                      padding: "10px 14px",
                      marginBottom: 12,
                      fontSize: 13,
                    }}
                  >
                    {clientImportMessage.text}
                  </div>
                )}

                {pendingClientImport && (
                  <div
                    style={{
                      background: "#FDECEC",
                      border: "1px solid rgba(179,38,30,0.3)",
                      borderRadius: 10,
                      padding: "10px 14px",
                      marginBottom: 12,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ fontSize: 13, color: "#B3261E" }}>
                      Found {pendingClientImport.duplicates.length} duplicate{pendingClientImport.duplicates.length === 1 ? "" : "s"} (matched by name). Replace the existing entries with the imported versions, or skip duplicates and only add the new ones?
                    </span>
                    <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                      <Btn size="sm" variant="secondary" onClick={() => resolveClientImportDuplicates("cancel")}>Cancel</Btn>
                      <Btn size="sm" variant="secondary" onClick={() => resolveClientImportDuplicates("skip")}>Skip duplicates</Btn>
                      <Btn size="sm" variant="danger" onClick={() => resolveClientImportDuplicates("replace")}>Replace duplicates</Btn>
                    </div>
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1.3fr) 36px", gap: 8, fontSize: 12, color: "var(--color-text-tertiary)", padding: "0 4px 6px" }}>
                  <span>Client name</span>
                  <span>Address</span>
                  <span></span>
                </div>
                <div style={{ maxHeight: 420, overflowY: "auto", paddingRight: 4 }}>
                  {clients.map((client, idx) => (
                    <div
                      key={client.id}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "minmax(0,1fr) minmax(0,1.3fr) 36px",
                        gap: 8,
                        marginBottom: 6,
                        alignItems: "center",
                        background: idx % 2 === 1 ? C.cream : "transparent",
                        borderRadius: 8,
                        padding: "3px 4px",
                      }}
                    >
                      <input value={client.name} onChange={(e) => updateClient(client.id, "name", e.target.value)} placeholder="Client name" />
                      <input value={client.address} onChange={(e) => updateClient(client.id, "address", e.target.value)} placeholder="Street, City, State ZIP" />
                      <IconBtn icon="trash" label="Remove client" variant="danger" onClick={() => removeClient(client.id)} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {settingsTab === "services" && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, gap: 8, flexWrap: "wrap" }}>
                  <Btn
                    size="sm"
                    variant="secondary"
                    icon="building-skyscraper"
                    onClick={() => serviceCsvInputRef.current && serviceCsvInputRef.current.click()}
                  >
                    Import from CSV/Excel
                  </Btn>
                  <Btn size="sm" variant="secondary" icon="plus" onClick={addService}>Add service</Btn>
                  <input
                    ref={serviceCsvInputRef}
                    type="file"
                    accept=".csv,text/csv,.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={handleServiceCsvFile}
                    style={{ display: "none" }}
                  />
                </div>
                <p style={{ fontSize: 12, color: "var(--color-text-tertiary)", margin: "0 0 12px" }}>
                  Accepts CSV or Excel (.xlsx) files. Required columns: <strong>name</strong>, <strong>description</strong>, <strong>price</strong>.
                </p>

                {serviceImportMessage && (
                  <div
                    style={{
                      background: serviceImportMessage.type === "error" ? "#FDECEC" : "#EAF4EE",
                      border: `1px solid ${serviceImportMessage.type === "error" ? "rgba(179,38,30,0.3)" : "rgba(60,122,110,0.3)"}`,
                      color: serviceImportMessage.type === "error" ? "#B3261E" : "#2E5F55",
                      borderRadius: 10,
                      padding: "10px 14px",
                      marginBottom: 12,
                      fontSize: 13,
                    }}
                  >
                    {serviceImportMessage.text}
                  </div>
                )}

                {pendingServiceImport && (
                  <div
                    style={{
                      background: "#FDECEC",
                      border: "1px solid rgba(179,38,30,0.3)",
                      borderRadius: 10,
                      padding: "10px 14px",
                      marginBottom: 12,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ fontSize: 13, color: "#B3261E" }}>
                      Found {pendingServiceImport.duplicates.length} duplicate{pendingServiceImport.duplicates.length === 1 ? "" : "s"} (matched by name). Replace the existing entries with the imported versions, or skip duplicates and only add the new ones?
                    </span>
                    <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                      <Btn size="sm" variant="secondary" onClick={() => resolveServiceImportDuplicates("cancel")}>Cancel</Btn>
                      <Btn size="sm" variant="secondary" onClick={() => resolveServiceImportDuplicates("skip")}>Skip duplicates</Btn>
                      <Btn size="sm" variant="danger" onClick={() => resolveServiceImportDuplicates("replace")}>Replace duplicates</Btn>
                    </div>
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1.4fr) 120px 36px", gap: 8, fontSize: 12, color: "var(--color-text-tertiary)", padding: "0 4px 6px" }}>
                  <span>Service name</span>
                  <span>Description</span>
                  <span>Default price ($)</span>
                  <span></span>
                </div>
                {services.map((service, idx) => (
                  <div
                    key={service.id}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "minmax(0,1fr) minmax(0,1.4fr) 120px 36px",
                      gap: 8,
                      marginBottom: 6,
                      alignItems: "center",
                      background: idx % 2 === 1 ? C.cream : "transparent",
                      borderRadius: 8,
                      padding: "3px 4px",
                    }}
                  >
                    <input value={service.name} onChange={(e) => updateService(service.id, "name", e.target.value)} placeholder="e.g. Consulting" />
                    <input value={service.description || ""} onChange={(e) => updateService(service.id, "description", e.target.value)} placeholder="What this service includes" />
                    <input type="number" min="0" step="0.01" value={service.defaultAmount} onChange={(e) => updateService(service.id, "defaultAmount", e.target.value)} />
                    <IconBtn icon="trash" label="Remove service" variant="danger" onClick={() => removeService(service.id)} />
                  </div>
                ))}
              </div>
            )}

            {settingsTab === "history" && (
              <div>
                {invoiceHistory.length === 0 ? (
                  <p style={{ fontSize: 13.5, color: "var(--color-text-secondary)", margin: 0 }}>
                    No invoices generated yet. Once you generate invoices, they'll show up here grouped by month so you can reuse them for a new batch.
                  </p>
                ) : (
                  <>
                    {pendingReuse ? (
                      <div
                        style={{
                          background: "#FDECEC",
                          border: "1px solid rgba(179,38,30,0.3)",
                          borderRadius: 10,
                          padding: "10px 14px",
                          marginBottom: 12,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          flexWrap: "wrap",
                        }}
                      >
                        <span style={{ fontSize: 13, color: "#B3261E" }}>
                          Some of these clients already have invoices in progress. Reusing will replace them. Continue?
                        </span>
                        <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                          <Btn size="sm" variant="secondary" onClick={() => setPendingReuse(null)}>Cancel</Btn>
                          <Btn
                            size="sm"
                            variant="danger"
                            onClick={() => applyReuse(pendingReuse.byClient, pendingReuse.newClients)}
                          >
                            Confirm
                          </Btn>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>
                          {selectedHistoryIds.length} selected
                        </span>
                        <Btn
                          size="sm"
                          variant="primary"
                          icon="refresh"
                          onClick={reuseSelectedHistory}
                          disabled={selectedHistoryIds.length === 0}
                        >
                          Reuse selected for new batch
                        </Btn>
                      </div>
                    )}

                    {groupInvoicesByMonth(invoiceHistory).map((group) => {
                      const expanded = !!expandedMonths[group.key];
                      return (
                        <div key={group.key} style={{ border: `1px solid ${C.border}`, borderRadius: 10, marginBottom: 10, overflow: "hidden" }}>
                          <button
                            onClick={() => toggleMonthExpanded(group.key)}
                            style={{
                              width: "100%",
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              padding: "10px 14px",
                              background: C.cream,
                              border: "none",
                              cursor: "pointer",
                            }}
                          >
                            <span style={{ fontWeight: 500, color: C.navy, fontSize: 14 }}>
                              {group.label} ({group.invoices.length})
                            </span>
                            <Icon name={expanded ? "chevron-up" : "chevron-down"} size={14} />
                          </button>
                          {expanded && (
                            <div style={{ padding: "8px 10px" }}>
                              <div style={{ display: "grid", gridTemplateColumns: "28px 70px minmax(0,1fr) 90px 90px", gap: 8, fontSize: 12, color: "var(--color-text-tertiary)", padding: "0 4px 6px" }}>
                                <span></span>
                                <span>Invoice #</span>
                                <span>Client</span>
                                <span>Date</span>
                                <span style={{ textAlign: "right" }}>Total</span>
                              </div>
                              {group.invoices.map((inv, idx) => {
                                const checked = selectedHistoryIds.includes(inv.id);
                                return (
                                  <label
                                    key={inv.id}
                                    style={{
                                      display: "grid",
                                      gridTemplateColumns: "28px 70px minmax(0,1fr) 90px 90px",
                                      gap: 8,
                                      alignItems: "center",
                                      padding: "6px 4px",
                                      borderRadius: 8,
                                      cursor: "pointer",
                                      background: checked ? "rgba(184,137,60,0.08)" : idx % 2 === 1 ? C.cream : "transparent",
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleHistorySelected(inv.id)}
                                      style={{ width: 16, height: 16, accentColor: C.brass }}
                                    />
                                    <span style={{ fontSize: 13, color: C.navy }}>#{String(inv.invoiceNumber).padStart(4, "0")}</span>
                                    <span style={{ fontSize: 13, color: C.navy, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                      {inv.clientName || "(unnamed client)"}
                                    </span>
                                    <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>
                                      {new Date(inv.invoiceDate + "T00:00:00").toLocaleDateString()}
                                    </span>
                                    <span style={{ fontSize: 13, textAlign: "right", color: C.navy, fontWeight: 500 }}>
                                      ${money(inv.total)}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            )}

            {settingsTab === "backup" && (
              <div>
                <p style={{ fontSize: 13.5, color: "var(--color-text-secondary)", marginTop: 0, lineHeight: 1.6 }}>
                  Your business info, client roster, and service catalog are saved automatically as you work. But that data
                  only lives in this conversation — if you start a new chat or something goes wrong, it won't carry over.
                  Download a backup file every so often (especially after editing your roster or prices) and keep it
                  somewhere safe, like email or a cloud drive folder.
                </p>

                {backupMessage && (
                  <div
                    style={{
                      background: backupMessage.type === "error" ? "#FDECEC" : "#EAF4EE",
                      border: `1px solid ${backupMessage.type === "error" ? "rgba(179,38,30,0.3)" : "rgba(60,122,110,0.3)"}`,
                      color: backupMessage.type === "error" ? "#B3261E" : "#2E5F55",
                      borderRadius: 10,
                      padding: "10px 14px",
                      marginBottom: 14,
                      fontSize: 13,
                    }}
                  >
                    {backupMessage.text}
                  </div>
                )}

                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <Btn variant="primary" icon="refresh" onClick={exportBackup}>Download backup</Btn>
                  <Btn
                    variant="secondary"
                    icon="building-skyscraper"
                    onClick={() => importInputRef.current && importInputRef.current.click()}
                  >
                    Restore from backup file
                  </Btn>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept="application/json"
                    onChange={handleImportFile}
                    style={{ display: "none" }}
                  />
                </div>

                <p style={{ fontSize: 12, color: "var(--color-text-tertiary)", marginTop: 14 }}>
                  Restoring a backup replaces your current business info, client roster, and services with whatever was
                  saved in that file. It does not affect this month's in-progress invoice batch.
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      <section style={{ marginBottom: "1.5rem" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>This month's invoices</h2>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <label style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>Invoice date</label>
            <input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px" }} />
          </div>
        </div>

        <div
          style={{
            position: "relative",
            background: C.cream,
            borderRadius: 12,
            padding: 12,
            marginBottom: 18,
            border: `1px solid ${C.border}`,
          }}
        >
          <Btn variant="accent" icon="building-skyscraper" onClick={() => setPickerOpen((o) => !o)} style={{ width: "100%" }}>
            Select clients for this month's batch
            {selectedClientIds.length > 0 && (
              <span
                style={{
                  marginLeft: 6,
                  background: C.navy,
                  color: "#fff",
                  borderRadius: 999,
                  fontSize: 12,
                  padding: "1px 8px",
                }}
              >
                {selectedClientIds.length}
              </span>
            )}
          </Btn>
          {pickerOpen && (
            <MultiClientPicker
              clients={clients}
              selectedIds={selectedClientIds}
              onToggle={toggleClientSelected}
              onAddAll={selectAllClients}
              onClose={() => setPickerOpen(false)}
            />
          )}
        </div>

        {selectedClientIds.length === 0 && (
          <div
            style={{
              textAlign: "center",
              padding: "2.5rem 1rem",
              color: "var(--color-text-tertiary)",
              fontSize: 14,
              border: `1px dashed ${C.border}`,
              borderRadius: 14,
            }}
          >
            <span style={{ display: "block", marginBottom: 8 }}><Icon name="building-skyscraper" size={26} /></span>
            No clients selected yet. Use the button above to choose clients for this month's batch.
          </div>
        )}

        {selectedClientIds.length > 1 && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              background: C.brassLight,
              border: `1px solid ${C.brass}`,
              borderRadius: 10,
              padding: "10px 14px",
              marginBottom: 14,
            }}
          >
            <span style={{ fontSize: 13, color: C.navy, fontWeight: 500, whiteSpace: "nowrap" }}>
              Add to all {selectedClientIds.length} clients:
            </span>
            <Select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  addServiceToAllSelected(e.target.value);
                  e.target.value = "";
                }
              }}
            >
              <option value="">Choose a service...</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>{s.name || "(unnamed service)"} — ${money(s.defaultAmount)}</option>
              ))}
            </Select>
          </div>
        )}

        {selectedClientIds.map((clientId) => {
          const client = getClient(clientId);
          if (!client) return null;
          const lines = clientLines[clientId] || [];
          return (
            <div
              key={clientId}
              style={{
                background: "#fff",
                border: `1px solid ${C.border}`,
                borderLeft: `4px solid ${C.brass}`,
                borderRadius: 12,
                padding: "1.1rem 1.25rem",
                marginBottom: 14,
                boxShadow: "0 1px 2px rgba(16,27,44,0.04)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                <div>
                  <p style={{ fontWeight: 500, fontSize: 15, margin: 0, color: C.navy }}>{client.name || "(unnamed client)"}</p>
                  <p style={{ fontSize: 13, color: "var(--color-text-secondary)", margin: "2px 0 0" }}>{client.address}</p>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {upcomingInvoiceNumbers[clientId] != null && (
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 500,
                        color: C.navy,
                        background: C.brassLight,
                        borderRadius: 999,
                        padding: "3px 10px",
                        whiteSpace: "nowrap",
                      }}
                    >
                      Invoice #{String(upcomingInvoiceNumbers[clientId]).padStart(4, "0")}
                    </span>
                  )}
                  <IconBtn icon="x" label="Remove from batch" variant="secondary" onClick={() => setRemoveConfirmFor(clientId)} />
                </div>
              </div>

              {removeConfirmFor === clientId && (
                <div
                  style={{
                    background: "#FDECEC",
                    border: "1px solid rgba(179,38,30,0.3)",
                    borderRadius: 10,
                    padding: "10px 14px",
                    marginBottom: 12,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <span style={{ fontSize: 13, color: "#B3261E" }}>
                    Remove {client.name || "this client"} from this month's batch?
                  </span>
                  <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                    <Btn size="sm" variant="secondary" onClick={() => setRemoveConfirmFor(null)}>Cancel</Btn>
                    <Btn
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        removeSelectedClient(clientId);
                        setRemoveConfirmFor(null);
                      }}
                    >
                      Confirm
                    </Btn>
                  </div>
                </div>
              )}

              {lines.length > 0 && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 70px 100px 56px 36px", gap: 8, fontSize: 12, color: "var(--color-text-tertiary)", padding: "0 4px 4px" }}>
                    <span>Service</span>
                    <span>Qty</span>
                    <span>Rate ($)</span>
                    <span style={{ textAlign: "center" }}>Tax</span>
                    <span></span>
                  </div>
                  {lines.map((line, idx) => (
                    <div
                      key={line.lineId}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "minmax(0,1fr) 70px 100px 56px 36px",
                        gap: 8,
                        marginBottom: 6,
                        alignItems: "center",
                        background: idx % 2 === 1 ? C.cream : "transparent",
                        borderRadius: 8,
                        padding: "3px 4px",
                      }}
                    >
                      <input value={line.description} onChange={(e) => updateClientLine(clientId, line.lineId, "description", e.target.value)} />
                      <input type="number" min="0" step="1" value={line.quantity} onChange={(e) => updateClientLine(clientId, line.lineId, "quantity", e.target.value)} />
                      <input type="number" min="0" step="0.01" value={line.amount} onChange={(e) => updateClientLine(clientId, line.lineId, "amount", e.target.value)} />
                      <div style={{ display: "flex", justifyContent: "center" }}>
                        <input
                          type="checkbox"
                          checked={!!line.taxed}
                          onChange={(e) => updateClientLine(clientId, line.lineId, "taxed", e.target.checked)}
                          style={{ width: 16, height: 16, accentColor: C.brass, cursor: "pointer" }}
                          aria-label="Apply tax to this service"
                        />
                      </div>
                      <IconBtn icon="x" label="Remove line" variant="danger" onClick={() => removeClientLine(clientId, line.lineId)} />
                    </div>
                  ))}
                </div>
              )}

              <div style={{ position: "relative" }}>
                <Btn
                  variant="secondary"
                  size="sm"
                  icon="plus"
                  onClick={() => setServicePickerFor((cur) => (cur === clientId ? null : clientId))}
                  style={{ width: "100%" }}
                >
                  Add services to this client...
                </Btn>
                {servicePickerFor === clientId && (
                  <MultiServicePicker
                    services={services}
                    existingServiceIds={lines.map((ln) => ln.serviceId)}
                    onAdd={(ids) => addServicesToClient(clientId, ids)}
                    onClose={() => setServicePickerFor(null)}
                  />
                )}
              </div>

              <div style={{ marginTop: 10 }}>
                <label style={{ fontSize: 12, color: "var(--color-text-tertiary)" }}>Notes to customer (optional)</label>
                <textarea
                  value={clientNotes[clientId] || ""}
                  onChange={(e) => updateClientNote(clientId, e.target.value)}
                  placeholder="Anything you'd like to include at the bottom of this client's invoice..."
                  style={{ width: "100%", minHeight: 60, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", fontSize: 13.5, fontFamily: "inherit" }}
                />
              </div>

              <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, fontSize: 13, color: "var(--color-text-secondary)" }}>
                  <span>Subtotal</span>
                  <span style={{ minWidth: 80, textAlign: "right" }}>${money(clientTotal(clientId))}</span>
                </div>
                {clientTaxTotal(clientId) > 0 && (
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, fontSize: 13, color: "var(--color-text-secondary)" }}>
                    <span>Tax ({business.taxRate}%)</span>
                    <span style={{ minWidth: 80, textAlign: "right" }}>${money(clientTaxTotal(clientId))}</span>
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "baseline", gap: 6, marginTop: 4 }}>
                  <span style={{ fontSize: 13, fontWeight: 500, color: "var(--color-text-secondary)" }}>Total</span>
                  <span style={{ minWidth: 80, textAlign: "right", fontWeight: 600, fontSize: 16, color: C.navy }}>${money(clientGrandTotal(clientId))}</span>
                </div>
              </div>
            </div>
          );
        })}

        {selectedClientIds.length > 0 && (
          clearConfirmOpen ? (
            <div
              style={{
                background: "#FDECEC",
                border: "1px solid rgba(179,38,30,0.3)",
                borderRadius: 10,
                padding: "10px 14px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <span style={{ fontSize: 13, color: "#B3261E" }}>
                Clear this month's batch? This removes all selected clients, their line items, and notes.
              </span>
              <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                <Btn size="sm" variant="secondary" onClick={() => setClearConfirmOpen(false)}>Cancel</Btn>
                <Btn
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    clearMonthlySelections();
                    setClearConfirmOpen(false);
                  }}
                >
                  Confirm
                </Btn>
              </div>
            </div>
          ) : (
            <Btn size="sm" variant="ghost" icon="x" onClick={() => setClearConfirmOpen(true)}>
              Clear this month's batch
            </Btn>
          )
        )}
      </section>

      {error && (
        <div style={{ color: "#B3261E", background: "#FDECEC", border: "1px solid rgba(179,38,30,0.3)", borderRadius: 10, padding: "10px 14px", marginBottom: 14, fontSize: 14 }}>
          {error}
        </div>
      )}

      <p style={{ fontSize: 12.5, color: "var(--color-text-tertiary)", marginBottom: 10 }}>
        If you select one client, you'll get a single PDF. If you select multiple clients, all their invoices are bundled into one .zip file (so your browser only needs to allow one download, not several).
      </p>

      <div
        style={{
          position: "sticky",
          bottom: 0,
          background: `linear-gradient(135deg, ${C.navy}, ${C.navyDeep})`,
          borderRadius: 14,
          padding: "1rem 1.25rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          boxShadow: "0 -2px 12px rgba(0,0,0,0.12)",
        }}
      >
        <div style={{ display: "flex", gap: 24 }}>
          <div>
            <p style={{ margin: 0, fontSize: 11, color: C.brassLight, textTransform: "uppercase", letterSpacing: "0.04em" }}>Clients selected</p>
            <p style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 500, color: "#fff" }}>{selectedClientIds.length}</p>
          </div>
          <div>
            <p style={{ margin: 0, fontSize: 11, color: C.brassLight, textTransform: "uppercase", letterSpacing: "0.04em" }}>Batch total</p>
            <p style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 500, color: "#fff" }}>${money(batchTotal)}</p>
          </div>
          <div>
            <p style={{ margin: 0, fontSize: 11, color: C.brassLight, textTransform: "uppercase", letterSpacing: "0.04em" }}>Next invoice #</p>
            <p style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 500, color: "#fff" }}>#{String(business.nextInvoiceNumber).padStart(4, "0")}</p>
          </div>
        </div>
        <Btn variant="primary" onClick={generateAll} disabled={generating}>
          {generating ? "Downloading..." : "Generate all invoices"}
        </Btn>
      </div>
    </div>
  );
}