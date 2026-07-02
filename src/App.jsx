import React, { useState, useEffect, useRef } from "react";

const STORAGE_KEY = "noble-house-invoice-app";

function uid() {
  return crypto.randomUUID();
}

const DEFAULT_HOTELS = [
  { id: uid(), name: "Argonaut Hotel", address: "495 Jefferson St, San Francisco, CA 94109" },
  { id: uid(), name: "Estancia La Jolla Hotel & Spa", address: "9700 N. Torrey Pines Rd, La Jolla, CA 92037" },
  { id: uid(), name: "Kona Kai San Diego Resort", address: "1551 Shelter Island Dr, San Diego, CA 92106" },
  { id: uid(), name: "L'Auberge Del Mar", address: "1540 Camino Del Mar, Del Mar, CA 92014" },
  { id: uid(), name: "River Terrace Inn", address: "1600 Soscol Ave, Napa, CA 94559" },
  { id: uid(), name: "San Diego Mission Bay Resort", address: "1775 E Mission Bay Dr, San Diego, CA 92109" },
  { id: uid(), name: "The Napa Valley Wine Train", address: "1275 McKinstry St, Napa, CA 94559" },
  { id: uid(), name: "The Portofino Hotel & Marina", address: "260 Portofino Way, Redondo Beach, CA 90277" },
  { id: uid(), name: "Gateway Canyons Resort & Spa", address: "43200 CO-141, Gateway, CO 81522" },
  { id: uid(), name: "Inn on Fifth", address: "699 5th Ave S, Naples, FL 34102" },
  { id: uid(), name: "LaPlaya Beach & Golf Resort", address: "9891 Gulf Shore Dr, Naples, FL 34108" },
  { id: uid(), name: "Little Palm Island Resort & Spa", address: "28500 Overseas Hwy, Little Torch Key, FL 33042" },
  { id: uid(), name: "Marquesa Hotel", address: "600 Fleming St, Key West, FL 33040" },
  { id: uid(), name: "Ocean Key Resort & Spa", address: "0 Duval St, Key West, FL 33040" },
  { id: uid(), name: "Pelican Grand Beach Resort", address: "2000 N Ocean Blvd, Fort Lauderdale, FL 33305" },
  { id: uid(), name: "Sole Miami, A Noble House Resort", address: "17315 Collins Ave, Sunny Isles Beach, FL 33160" },
  { id: uid(), name: "Jekyll Island Club Resort", address: "371 Riverview Dr, Jekyll Island, GA 31527" },
  { id: uid(), name: "Jekyll Ocean Club", address: "80 Ocean Way, Jekyll Island, GA 31527" },
  { id: uid(), name: "Chatham Inn Relais & Chateaux", address: "359 Main St, Chatham, MA 02633" },
  { id: uid(), name: "Corazon Cabo Resort & Spa", address: "Pelicanos 225, El Medano Ejidal, 23453 Cabo San Lucas, BCS, Mexico" },
  { id: uid(), name: "The Baxter Hotel", address: "105 W Main St, Bozeman, MT 59715" },
  { id: uid(), name: "Hart's Camp", address: "33315-B Cape Kiwanda Dr, Pacific City, OR 97135" },
  { id: uid(), name: "Headlands Coastal Lodge & Spa", address: "33000 Cape Kiwanda Dr, Pacific City, OR 97135" },
  { id: uid(), name: "Inn at Cape Kiwanda", address: "33105 Cape Kiwanda Dr, Pacific City, OR 97135" },
  { id: uid(), name: "The Stella Hotel", address: "4100 Lake Atlas Dr, Bryan, TX 77807" },
  { id: uid(), name: "The Edgewater Hotel", address: "2411 Alaskan Way, Pier 67, Seattle, WA 98121" },
  { id: uid(), name: "Hotel Terra Jackson Hole", address: "3335 West Village Dr, Teton Village, WY 83025" },
  { id: uid(), name: "Snake River Sporting Club", address: "14885 Sporting Club Rd, Jackson, WY 83001" },
  { id: uid(), name: "Teton Mountain Lodge & Spa", address: "3385 Cody Ln, Teton Village, WY 83025" },
  { id: uid(), name: "Teton Private Residences", address: "c/o Teton Mountain Lodge & Spa, 3385 Cody Ln, Teton Village, WY 83025" },
];

const DEFAULT_SERVICES = [
  { id: uid(), name: "GBP management", defaultAmount: 150 },
  { id: uid(), name: "AI chat widget", defaultAmount: 100 },
  { id: uid(), name: "Monthly maintenance", defaultAmount: 75 },
];

function money(n) {
  const num = Number(n) || 0;
  return num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function lineTotal(line) {
  return (Number(line.quantity) || 0) * (Number(line.amount) || 0);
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

// Multi-select checklist popover for picking several hotels at once
function MultiHotelPicker({ hotels, selectedIds, onToggle, onAddAll, onClose }) {
  const [query, setQuery] = useState("");
  const filtered = hotels.filter((h) => h.name.toLowerCase().includes(query.toLowerCase()));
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
          placeholder="Search hotels..."
          style={{ width: "100%", border: `1px solid ${C.border}`, borderRadius: 7, padding: "8px 10px", fontSize: 14 }}
        />
      </div>
      <div style={{ maxHeight: 280, overflowY: "auto" }}>
        {filtered.length === 0 && (
          <p style={{ padding: "14px 16px", fontSize: 13, color: "var(--color-text-tertiary)", margin: 0 }}>No hotels match.</p>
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
              <span style={{ color: C.navy }}>{h.name || "(unnamed hotel)"}</span>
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

function buildInvoicePdfBlob(business, hotel, lines, invoiceNumber, invoiceDateStr) {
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
  pdf.text("BILLED TO", margin, y, { size: 9, bold: true, color: lightGray });
  y += 15;
  pdf.text(hotel.name || "Hotel name", margin, y, { size: 12, bold: true, color: navy });
  y += 14;
  const hotelAddrLines = (hotel.address || "").split("\n").filter(Boolean);
  hotelAddrLines.forEach((line) => {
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
  const descMaxWidth = tableW - 110;

  pdf.rect(tableX, y, tableW, 22, { color: navy });
  pdf.text("SERVICE", tableX + 8, y + 15, { size: 9.5, bold: true, color: [255, 255, 255] });
  pdf.text("PRICE", priceColX, y + 15, { size: 9.5, bold: true, align: "right", color: [255, 255, 255] });
  y += 22;

  const rows = lines.length ? lines : [{ description: "(no services selected)", quantity: 1, amount: 0 }];
  const taxRate = (Number(business.taxRate) || 0) / 100;
  rows.forEach((line, idx) => {
    const qty = Number(line.quantity) || 1;
    const baseDesc = line.description || "(unnamed service)";
    let desc = qty > 1 ? `${baseDesc} (x${qty})` : baseDesc;
    if (line.taxed) desc += "  *";
    const wrapped = pdf.wrapText(desc, descMaxWidth, 9.5, false);
    const rowH = Math.max(22, wrapped.length * 12 + 8);

    if (idx % 2 === 1) {
      pdf.rect(tableX, y, tableW, rowH, { color: [250, 247, 241] });
    }
    wrapped.forEach((ln, lidx) => {
      pdf.text(ln, tableX + 8, y + 15 + lidx * 12, { size: 9.5, color: darkText });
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
  }

  const pdfString = pdf.build();
  return new Blob([pdfString], { type: "application/pdf" });
}
export default function InvoiceGenerator() {
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [settingsTab, setSettingsTab] = useState("business");
  const [pickerOpen, setPickerOpen] = useState(false);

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

  const [hotels, setHotels] = useState(DEFAULT_HOTELS);
  const [services, setServices] = useState(DEFAULT_SERVICES);

  const [selectedHotelIds, setSelectedHotelIds] = useState([]);
  const [hotelLines, setHotelLines] = useState({});
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef(null);
  const importInputRef = useRef(null);
  const saveTimeout = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const value = localStorage.getItem(STORAGE_KEY);
        if (value) {
          const parsed = JSON.parse(value);
          if (parsed.business) setBusiness((b) => ({ ...b, ...parsed.business }));
          if (parsed.hotels && parsed.hotels.length) setHotels(parsed.hotels);
          if (parsed.services && parsed.services.length) setServices(parsed.services);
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
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ business, hotels, services }));
        setSavedNote("Saved");
        setTimeout(() => setSavedNote(""), 1500);
      } catch (e) {
        // ignore transient save errors
      } finally {
        setSaving(false);
      }
    }, 600);
    return () => clearTimeout(saveTimeout.current);
  }, [business, hotels, services, loaded]);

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
      hotels,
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
        if (parsed.hotels && parsed.hotels.length) setHotels(parsed.hotels);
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

  function addHotel() {
    setHotels((hs) => [...hs, { id: uid(), name: "", address: "" }]);
  }
  function resetHotelsToDefault() {
    setHotels(DEFAULT_HOTELS.map((h) => ({ ...h, id: uid() })));
    setShowResetConfirm(false);
  }
  function updateHotel(id, field, value) {
    setHotels((hs) => hs.map((h) => (h.id === id ? { ...h, [field]: value } : h)));
  }
  function removeHotel(id) {
    setHotels((hs) => hs.filter((h) => h.id !== id));
    setSelectedHotelIds((ids) => ids.filter((i) => i !== id));
    setHotelLines((lines) => {
      const copy = { ...lines };
      delete copy[id];
      return copy;
    });
  }

  function addService() {
    setServices((ss) => [...ss, { id: uid(), name: "", defaultAmount: 0 }]);
  }
  function updateService(id, field, value) {
    setServices((ss) => ss.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  }
  function removeService(id) {
    setServices((ss) => ss.filter((s) => s.id !== id));
  }

  function toggleHotelSelected(id) {
    setSelectedHotelIds((ids) => {
      if (ids.includes(id)) {
        return ids.filter((i) => i !== id);
      }
      setHotelLines((lines) => (lines[id] ? lines : { ...lines, [id]: [] }));
      return [...ids, id];
    });
  }

  function removeSelectedHotel(id) {
    setSelectedHotelIds((ids) => ids.filter((i) => i !== id));
  }

  function addServiceToHotel(hotelId, serviceId) {
    const service = services.find((s) => s.id === serviceId);
    if (!service) return;
    setHotelLines((lines) => {
      const current = lines[hotelId] || [];
      return {
        ...lines,
        [hotelId]: [
          ...current,
          {
            lineId: uid(),
            serviceId: service.id,
            description: service.name,
            quantity: 1,
            amount: Number(service.defaultAmount) || 0,
            taxed: false,
          },
        ],
      };
    });
  }

  function addServiceToAllSelected(serviceId) {
    const service = services.find((s) => s.id === serviceId);
    if (!service) return;
    setHotelLines((lines) => {
      const updated = { ...lines };
      selectedHotelIds.forEach((hotelId) => {
        const current = updated[hotelId] || [];
        updated[hotelId] = [
          ...current,
          {
            lineId: uid(),
            serviceId: service.id,
            description: service.name,
            quantity: 1,
            amount: Number(service.defaultAmount) || 0,
            taxed: false,
          },
        ];
      });
      return updated;
    });
  }

  function updateHotelLine(hotelId, lineId, field, value) {
    setHotelLines((lines) => ({
      ...lines,
      [hotelId]: (lines[hotelId] || []).map((ln) =>
        ln.lineId === lineId ? { ...ln, [field]: value } : ln
      ),
    }));
  }

  function removeHotelLine(hotelId, lineId) {
    setHotelLines((lines) => ({
      ...lines,
      [hotelId]: (lines[hotelId] || []).filter((ln) => ln.lineId !== lineId),
    }));
  }

  function hotelTotal(hotelId) {
    return (hotelLines[hotelId] || []).reduce((sum, ln) => sum + lineTotal(ln), 0);
  }

  function hotelTaxTotal(hotelId) {
    const rate = (Number(business.taxRate) || 0) / 100;
    return (hotelLines[hotelId] || []).reduce((sum, ln) => sum + (ln.taxed ? lineTotal(ln) * rate : 0), 0);
  }

  function hotelGrandTotal(hotelId) {
    return hotelTotal(hotelId) + hotelTaxTotal(hotelId);
  }

  function getHotel(id) {
    return hotels.find((h) => h.id === id);
  }

  const batchTotal = selectedHotelIds.reduce((sum, id) => sum + hotelGrandTotal(id), 0);

  async function generateAll() {
    setError("");
    const toGenerate = selectedHotelIds.map((id) => getHotel(id)).filter(Boolean);
    if (toGenerate.length === 0) {
      setError("Select at least one hotel before generating invoices.");
      return;
    }
    const missingName = toGenerate.find((h) => !h.name.trim());
    if (missingName) {
      setError("One of the selected hotels is missing a name. Check your hotel roster in settings.");
      return;
    }
    setGenerating(true);
    try {
      let num = business.nextInvoiceNumber || 1;
      const pdfFiles = [];

      for (const hotel of toGenerate) {
        const lines = hotelLines[hotel.id] || [];
        const blob = buildInvoicePdfBlob(business, hotel, lines, num, invoiceDate);
        const arrayBuffer = await blob.arrayBuffer();
        const safeName = (hotel.name || "hotel").replace(/[^a-z0-9]+/gi, "_").toLowerCase();
        pdfFiles.push({
          name: `invoice_${String(num).padStart(4, "0")}_${safeName}.pdf`,
          data: new Uint8Array(arrayBuffer),
        });
        num += 1;
      }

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
        downloadName = `Noble_House_Invoices_${monthLabel}.zip`;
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
    setSelectedHotelIds([]);
    setHotelLines({});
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
          <p style={{ margin: 0, fontSize: 11, letterSpacing: "0.06em", color: C.brassLight, textTransform: "uppercase" }}>
            Noble House Hotels &amp; Resorts
          </p>
          <h1 style={{ margin: "4px 0 0", color: "#fff", fontWeight: 500 }}>Invoice generator</h1>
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
              ["hotels", `Hotel roster (${hotels.length})`],
              ["services", `Services (${services.length})`],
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

            {settingsTab === "hotels" && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12, gap: 8 }}>
                  <Btn size="sm" variant="ghost" icon="refresh" onClick={() => setShowResetConfirm(true)}>
                    Restore full 30-hotel roster
                  </Btn>
                  <Btn size="sm" variant="secondary" icon="plus" onClick={addHotel}>Add hotel</Btn>
                </div>
                {showResetConfirm && (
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
                      This replaces your current list with the full 30-hotel roster. Any edits to existing hotels will be lost.
                    </span>
                    <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                      <Btn size="sm" variant="secondary" onClick={() => setShowResetConfirm(false)}>Cancel</Btn>
                      <Btn size="sm" variant="danger" onClick={resetHotelsToDefault}>Yes, restore</Btn>
                    </div>
                  </div>
                )}
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1.3fr) 36px", gap: 8, fontSize: 12, color: "var(--color-text-tertiary)", padding: "0 4px 6px" }}>
                  <span>Hotel name</span>
                  <span>Address</span>
                  <span></span>
                </div>
                <div style={{ maxHeight: 420, overflowY: "auto", paddingRight: 4 }}>
                  {hotels.map((hotel, idx) => (
                    <div
                      key={hotel.id}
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
                      <input value={hotel.name} onChange={(e) => updateHotel(hotel.id, "name", e.target.value)} placeholder="Hotel name" />
                      <input value={hotel.address} onChange={(e) => updateHotel(hotel.id, "address", e.target.value)} placeholder="Street, City, State ZIP" />
                      <IconBtn icon="trash" label="Remove hotel" variant="danger" onClick={() => removeHotel(hotel.id)} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {settingsTab === "services" && (
              <div>
                <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
                  <Btn size="sm" variant="secondary" icon="plus" onClick={addService}>Add service</Btn>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 140px 36px", gap: 8, fontSize: 12, color: "var(--color-text-tertiary)", padding: "0 4px 6px" }}>
                  <span>Service name</span>
                  <span>Default price ($)</span>
                  <span></span>
                </div>
                {services.map((service, idx) => (
                  <div
                    key={service.id}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "minmax(0,1fr) 140px 36px",
                      gap: 8,
                      marginBottom: 6,
                      alignItems: "center",
                      background: idx % 2 === 1 ? C.cream : "transparent",
                      borderRadius: 8,
                      padding: "3px 4px",
                    }}
                  >
                    <input value={service.name} onChange={(e) => updateService(service.id, "name", e.target.value)} placeholder="e.g. GBP management" />
                    <input type="number" min="0" step="0.01" value={service.defaultAmount} onChange={(e) => updateService(service.id, "defaultAmount", e.target.value)} />
                    <IconBtn icon="trash" label="Remove service" variant="danger" onClick={() => removeService(service.id)} />
                  </div>
                ))}
              </div>
            )}

            {settingsTab === "backup" && (
              <div>
                <p style={{ fontSize: 13.5, color: "var(--color-text-secondary)", marginTop: 0, lineHeight: 1.6 }}>
                  Your business info, hotel roster, and service catalog are saved automatically as you work. But that data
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
                  Restoring a backup replaces your current business info, hotel roster, and services with whatever was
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
            Select hotels for this month's batch
            {selectedHotelIds.length > 0 && (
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
                {selectedHotelIds.length}
              </span>
            )}
          </Btn>
          {pickerOpen && (
            <MultiHotelPicker
              hotels={hotels}
              selectedIds={selectedHotelIds}
              onToggle={toggleHotelSelected}
              onClose={() => setPickerOpen(false)}
            />
          )}
        </div>

        {selectedHotelIds.length === 0 && (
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
            No hotels selected yet. Use the button above to choose hotels for this month's batch.
          </div>
        )}

        {selectedHotelIds.length > 1 && (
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
              Add to all {selectedHotelIds.length} hotels:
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

        {selectedHotelIds.map((hotelId) => {
          const hotel = getHotel(hotelId);
          if (!hotel) return null;
          const lines = hotelLines[hotelId] || [];
          return (
            <div
              key={hotelId}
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
                  <p style={{ fontWeight: 500, fontSize: 15, margin: 0, color: C.navy }}>{hotel.name || "(unnamed hotel)"}</p>
                  <p style={{ fontSize: 13, color: "var(--color-text-secondary)", margin: "2px 0 0" }}>{hotel.address}</p>
                </div>
                <IconBtn icon="x" label="Remove from batch" variant="secondary" onClick={() => removeSelectedHotel(hotelId)} />
              </div>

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
                      <input value={line.description} onChange={(e) => updateHotelLine(hotelId, line.lineId, "description", e.target.value)} />
                      <input type="number" min="0" step="1" value={line.quantity} onChange={(e) => updateHotelLine(hotelId, line.lineId, "quantity", e.target.value)} />
                      <input type="number" min="0" step="0.01" value={line.amount} onChange={(e) => updateHotelLine(hotelId, line.lineId, "amount", e.target.value)} />
                      <div style={{ display: "flex", justifyContent: "center" }}>
                        <input
                          type="checkbox"
                          checked={!!line.taxed}
                          onChange={(e) => updateHotelLine(hotelId, line.lineId, "taxed", e.target.checked)}
                          style={{ width: 16, height: 16, accentColor: C.brass, cursor: "pointer" }}
                          aria-label="Apply tax to this service"
                        />
                      </div>
                      <IconBtn icon="x" label="Remove line" variant="danger" onClick={() => removeHotelLine(hotelId, line.lineId)} />
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <Select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      addServiceToHotel(hotelId, e.target.value);
                      e.target.value = "";
                    }
                  }}
                >
                  <option value="">+ Add a service to just this hotel...</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>{s.name || "(unnamed service)"} — ${money(s.defaultAmount)}</option>
                  ))}
                </Select>
              </div>

              <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, fontSize: 13, color: "var(--color-text-secondary)" }}>
                  <span>Subtotal</span>
                  <span style={{ minWidth: 80, textAlign: "right" }}>${money(hotelTotal(hotelId))}</span>
                </div>
                {hotelTaxTotal(hotelId) > 0 && (
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, fontSize: 13, color: "var(--color-text-secondary)" }}>
                    <span>Tax ({business.taxRate}%)</span>
                    <span style={{ minWidth: 80, textAlign: "right" }}>${money(hotelTaxTotal(hotelId))}</span>
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "baseline", gap: 6, marginTop: 4 }}>
                  <span style={{ fontSize: 13, fontWeight: 500, color: "var(--color-text-secondary)" }}>Total</span>
                  <span style={{ minWidth: 80, textAlign: "right", fontWeight: 600, fontSize: 16, color: C.navy }}>${money(hotelGrandTotal(hotelId))}</span>
                </div>
              </div>
            </div>
          );
        })}

        {selectedHotelIds.length > 0 && (
          <Btn size="sm" variant="ghost" icon="x" onClick={clearMonthlySelections}>
            Clear this month's batch
          </Btn>
        )}
      </section>

      {error && (
        <div style={{ color: "#B3261E", background: "#FDECEC", border: "1px solid rgba(179,38,30,0.3)", borderRadius: 10, padding: "10px 14px", marginBottom: 14, fontSize: 14 }}>
          {error}
        </div>
      )}

      <p style={{ fontSize: 12.5, color: "var(--color-text-tertiary)", marginBottom: 10 }}>
        If you select one hotel, you'll get a single PDF. If you select multiple hotels, all their invoices are bundled into one .zip file (so your browser only needs to allow one download, not several).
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
            <p style={{ margin: 0, fontSize: 11, color: C.brassLight, textTransform: "uppercase", letterSpacing: "0.04em" }}>Hotels selected</p>
            <p style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 500, color: "#fff" }}>{selectedHotelIds.length}</p>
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