import { jsPDF } from "jspdf";
import type { CommonDocumentGroup, DocumentStatus, SmartChecklistPayload } from "../types";

const STATUS_LABELS: Record<DocumentStatus, string> = {
  available: "Available",
  pending: "Pending",
  not_applicable: "Not Applicable",
  needs_verification: "Needs Verification",
};

const REQ_LABELS: Record<string, string> = {
  mandatory: "Mandatory",
  optional: "Optional",
  conditional: "Conditional",
  needs_verification: "Needs Verification",
};

// Keep PDF text safe for jsPDF built-in Helvetica (replaces Rupee symbol with Rs. for crisp rendering).
// Built-in PDF Helvetica cannot shape Devanagari/Bengali scripts; disclose clearly instead of rendering blank text.
function safePdfText(input: string | undefined | null): string {
  if (!input) return "";
  const raw = String(input).trim();
  const cleaned = raw
    .replace(/₹/g, "Rs. ")
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned && /[\u0900-\u09FF]/.test(raw)) {
    return "[Non-Latin text omitted — use Print (Ctrl+P) or switch to English for full PDF text]";
  }
  return cleaned;
}

export function exportSmartChecklistsToPdf(opts: {
  checklists: SmartChecklistPayload[];
  statusesBySlug: Record<string, Record<string, DocumentStatus>>;
  commonDocuments: CommonDocumentGroup[];
  activeSlug?: string;
  exportAll?: boolean;
}) {
  const { checklists, statusesBySlug, commonDocuments, activeSlug, exportAll } = opts;
  const targets =
    exportAll || !activeSlug
      ? checklists
      : checklists.filter((c) => c.scheme_slug === activeSlug);
  if (targets.length === 0) return;

  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 40;
  const contentWidth = pageWidth - marginX * 2;
  let y = 0;

  const drawHeader = (isFirst: boolean) => {
    // Navy brand header bar
    doc.setFillColor(16, 42, 67); // #102A43
    doc.rect(0, 0, pageWidth, isFirst ? 68 : 44, "F");
    // Saffron-white-green civic hairline
    doc.setFillColor(245, 158, 11); // #F59E0B
    doc.rect(0, isFirst ? 68 : 44, pageWidth / 3, 3, "F");
    doc.setFillColor(255, 255, 255);
    doc.rect(pageWidth / 3, isFirst ? 68 : 44, pageWidth / 3, 3, "F");
    doc.setFillColor(5, 150, 105); // #059669
    doc.rect((pageWidth / 3) * 2, isFirst ? 68 : 44, pageWidth / 3, 3, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(isFirst ? 17 : 12);
    doc.text("SchemeSaathi - Smart Document Checklist", marginX, isFirst ? 31 : 27);
    if (isFirst) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      doc.setTextColor(203, 213, 225);
      const generatedStr = new Date().toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
      doc.text(
        `Generated: ${generatedStr}  |  Prepared strictly for guidance — always verify final rules on official portals`,
        marginX,
        50
      );
    }
    y = isFirst ? 92 : 66;
  };

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      drawHeader(false);
    }
  };

  const writeWrapped = (
    text: string,
    x: number,
    maxWidth: number,
    fontSize: number,
    lineHeight: number,
    style: "normal" | "bold" = "normal",
    color: [number, number, number] = [30, 41, 59]
  ) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(safePdfText(text), maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(lineHeight + 4);
      doc.text(line, x, y);
      y += lineHeight;
    }
  };

  drawHeader(true);

  targets.forEach((checklist, idx) => {
    if (idx > 0) {
      doc.addPage();
      drawHeader(false);
    }

    const statuses = statusesBySlug[checklist.scheme_slug] || {};
    const docStatuses = checklist.documents.map((d) => statuses[d.id] || d.status);
    const total = checklist.documents.length;
    const available = docStatuses.filter((s) => s === "available").length;
    const pending = docStatuses.filter((s) => s === "pending").length;
    const na = docStatuses.filter((s) => s === "not_applicable").length;
    const verify = docStatuses.filter((s) => s === "needs_verification").length;
    const denominator = available + pending;
    const listIncomplete =
      Boolean(checklist.has_unresolved_requirements) ||
      checklist.list_completeness === "missing_source" ||
      checklist.list_completeness === "partial_unverified" ||
      !checklist.has_raw_documents ||
      verify > 0;
    const progress = denominator > 0 ? Math.max(0, Math.min(100, Math.round((available / denominator) * 100))) : 0;

    // Scheme banner box
    const titleLines = doc.splitTextToSize(safePdfText(checklist.scheme_title), contentWidth - 24) as string[];
    const boxHeight = Math.max(56, 32 + titleLines.length * 16);
    ensureSpace(boxHeight + 16);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, y, contentWidth, boxHeight, 6, 6, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13.5);
    doc.setTextColor(16, 42, 67);
    doc.text(titleLines, marginX + 12, y + 20);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const verifiedText = checklist.checked_at?.trim() ? `Record checked: ${checklist.checked_at}` : "Official verification pending";
    const metaLine = `${checklist.is_state_scheme ? `State Scheme (${checklist.state})` : "Central Government Scheme"}  |  ${safePdfText(checklist.ministry)}  |  ${verifiedText}`;
    doc.text(doc.splitTextToSize(metaLine, contentWidth - 24) as string[], marginX + 12, y + 24 + titleLines.length * 14);
    y += boxHeight + 14;

    // Progress summary strip
    ensureSpace(58);
    const cards = [
      { label: "Total", value: String(total), color: [16, 42, 67] as [number, number, number] },
      { label: "Available", value: String(available), color: [5, 150, 105] as [number, number, number] },
      { label: "Pending", value: String(pending), color: [217, 119, 6] as [number, number, number] },
      { label: "Not Applicable", value: String(na), color: [100, 116, 139] as [number, number, number] },
      { label: "Verify", value: String(verify), color: [161, 98, 7] as [number, number, number] },
      { label: "Progress", value: `${progress}%`, color: [37, 99, 235] as [number, number, number] },
    ];
    const cardGap = 6;
    const cardW = (contentWidth - cardGap * (cards.length - 1)) / cards.length;
    cards.forEach((c, ci) => {
      const cx = marginX + ci * (cardW + cardGap);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(cx, y, cardW, 42, 4, 4, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(c.color[0], c.color[1], c.color[2]);
      doc.text(c.value, cx + cardW / 2, y + 19, { align: "center" });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(c.label, cx + cardW / 2, y + 33, { align: "center" });
    });
    y += 56;

    if (listIncomplete) {
      ensureSpace(26);
      writeWrapped(
        "Note: All currently listed items above are tracked, but additional or unverified document requirements need confirmation on the official portal.",
        marginX,
        contentWidth,
        8.5,
        12,
        "bold",
        [161, 98, 7]
      );
      y += 6;
    }

    // Non-sensitive profile summary (only if consented)
    const profileEntries = Object.entries(checklist.profile_summary || {});
    if (profileEntries.length > 0) {
      ensureSpace(32);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(16, 42, 67);
      doc.text("Beneficiary Profile Context (Non-sensitive summary)", marginX, y);
      y += 12;
      const summaryText = profileEntries.map(([k, v]) => `${k}: ${v}`).join("  |  ");
      writeWrapped(summaryText, marginX, contentWidth, 8.5, 12, "normal", [71, 85, 105]);
      y += 8;
    }

    // Group documents cleanly into Required, Optional/Conditional, and Needs Verification
    const groups = [
      {
        title: "Required Documents (Mandatory)",
        items: checklist.documents.filter((d) => d.requirement_level === "mandatory"),
      },
      {
        title: "Optional & Conditional Documents",
        items: checklist.documents.filter(
          (d) => d.requirement_level === "optional" || d.requirement_level === "conditional"
        ),
      },
      {
        title: "Documents Needing Verification",
        items: checklist.documents.filter((d) => d.requirement_level === "needs_verification"),
      },
    ];

    for (const group of groups) {
      if (group.items.length === 0) continue;
      ensureSpace(36);
      doc.setFillColor(241, 245, 249);
      doc.rect(marginX, y, contentWidth, 20, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(16, 42, 67);
      doc.text(`${group.title} (${group.items.length})`, marginX + 8, y + 13.5);
      y += 28;

      for (const item of group.items) {
        const st = statuses[item.id] || item.status;
        const nameLines = doc.splitTextToSize(safePdfText(item.name), contentWidth - 135) as string[];
        const metaParts = [
          REQ_LABELS[item.requirement_level] || item.requirement_level,
          item.validity_or_format ? `Format/Validity: ${item.validity_or_format}` : "",
        ].filter(Boolean);
        const descLines = doc.splitTextToSize(safePdfText(item.why_required), contentWidth - 20) as string[];
        const itemHeight = 16 + nameLines.length * 12 + descLines.length * 10 + (metaParts.length ? 12 : 0);

        ensureSpace(itemHeight + 8);
        doc.setDrawColor(226, 232, 240);
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(marginX, y, contentWidth, itemHeight, 4, 4, "FD");

        // Status pill
        const badgeColor: [number, number, number] =
          st === "available"
            ? [5, 150, 105]
            : st === "pending"
              ? [217, 119, 6]
              : st === "needs_verification"
                ? [161, 98, 7]
                : [100, 116, 139];
        doc.setFillColor(badgeColor[0], badgeColor[1], badgeColor[2]);
        doc.roundedRect(marginX + contentWidth - 104, y + 7, 94, 16, 8, 8, "F");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.5);
        doc.setTextColor(255, 255, 255);
        doc.text(STATUS_LABELS[st] || st, marginX + contentWidth - 57, y + 17.5, { align: "center" });

        // Title
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text(nameLines, marginX + 10, y + 17);

        let innerY = y + 18 + nameLines.length * 11;
        if (metaParts.length > 0) {
          doc.setFont("helvetica", "bold");
          doc.setFontSize(7.5);
          doc.setTextColor(37, 99, 235);
          doc.text(safePdfText(metaParts.join("  |  ")), marginX + 10, innerY);
          innerY += 11;
        }
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text(descLines, marginX + 10, innerY);

        y += itemHeight + 7;
      }
      y += 6;
    }

    // Important Instructions
    if (checklist.important_instructions) {
      ensureSpace(36);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(16, 42, 67);
      doc.text("Important Instructions", marginX, y);
      y += 13;
      writeWrapped(checklist.important_instructions, marginX, contentWidth, 8.5, 11.5, "normal", [71, 85, 105]);
      y += 8;
    }

    // Official source link
    ensureSpace(36);
    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(191, 219, 254);
    doc.roundedRect(marginX, y, contentWidth, 34, 4, 4, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(30, 64, 175);
    doc.text("Official Scheme Source & Application Portal:", marginX + 10, y + 13);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(37, 99, 235);
    doc.text(safePdfText(checklist.apply_url || checklist.source_url), marginX + 10, y + 25);
    y += 46;
  });

  // Common documents comparison table if exporting multiple schemes
  if (targets.length > 1 && commonDocuments.length > 0) {
    ensureSpace(60);
    doc.setFillColor(241, 245, 249);
    doc.rect(marginX, y, contentWidth, 22, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(16, 42, 67);
    doc.text(`Common Documents Across Selected Schemes (${commonDocuments.length})`, marginX + 8, y + 14.5);
    y += 30;
    for (const group of commonDocuments) {
      ensureSpace(36);
      writeWrapped(
        `${group.display_name} — Shared by ${group.scheme_count} schemes${group.has_different_conditions ? " [Different validity/format conditions apply]" : ""}`,
        marginX + 6,
        contentWidth - 12,
        9,
        12,
        "bold",
        [15, 23, 42]
      );
      for (const entry of group.entries) {
        const condText = entry.validity_or_format ? ` (${entry.validity_or_format})` : "";
        writeWrapped(
          `- ${entry.scheme_title}: ${REQ_LABELS[entry.requirement_level] || entry.requirement_level}${condText}`,
          marginX + 16,
          contentWidth - 22,
          8,
          11,
          "normal",
          [71, 85, 105]
        );
      }
      y += 4;
    }
  }

  // Footer with page numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 32, pageWidth - marginX, pageHeight - 32);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      "SchemeSaathi Citizen Document Guide  |  This checklist does not submit any government application.",
      marginX,
      pageHeight - 18
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 18, { align: "right" });
  }

  const fileSlug =
    targets.length === 1
      ? targets[0].scheme_slug.replace(/[^a-z0-9-]/gi, "-").slice(0, 48)
      : `multi-scheme-${targets.length}`;
  doc.save(`schemesaathi-checklist-${fileSlug}.pdf`);
}
