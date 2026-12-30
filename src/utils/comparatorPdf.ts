import { jsPDF } from "jspdf";
import type {
  BalancedFinalRecommendation,
  ComparatorCriterionStatus,
  ComparisonAiAnalysis,
  SchemeComparisonResult,
  SchemeCompatibilityResult,
} from "../types";

const STATUS_LABELS: Record<ComparatorCriterionStatus, string> = {
  required: "Required",
  not_required: "Not required",
  conditional: "Conditional",
  unavailable: "Unavailable",
};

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

export function exportComparisonToPdf(opts: {
  comparison: SchemeComparisonResult;
  compatibility?: SchemeCompatibilityResult | null;
  balancedRecommendation?: BalancedFinalRecommendation | null;
  aiAnalysis?: ComparisonAiAnalysis | null;
  simpleLanguage?: boolean;
}) {
  const { comparison, compatibility, balancedRecommendation, aiAnalysis, simpleLanguage } = opts;
  const cols = comparison.columns;
  if (cols.length < 2) return;

  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "portrait" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2;
  let y = 0;

  const drawHeader = (isFirst: boolean) => {
    doc.setFillColor(16, 42, 67); // #102A43
    doc.rect(0, 0, pageWidth, isFirst ? 68 : 42, "F");
    doc.setFillColor(245, 158, 11); // #F59E0B
    doc.rect(0, isFirst ? 68 : 42, pageWidth / 3, 3, "F");
    doc.setFillColor(255, 255, 255);
    doc.rect(pageWidth / 3, isFirst ? 68 : 42, pageWidth / 3, 3, "F");
    doc.setFillColor(5, 150, 105); // #059669
    doc.rect((pageWidth / 3) * 2, isFirst ? 68 : 42, pageWidth / 3, 3, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(isFirst ? 16 : 11.5);
    doc.text("SchemeSaathi - Smart Scheme Comparator", marginX, isFirst ? 30 : 26);
    if (isFirst) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(203, 213, 225);
      const dt = new Date(comparison.generated_at || Date.now()).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
      doc.text(
        `Compared: ${dt}  |  Understand the Difference. Choose What Suits You.`,
        marginX,
        49
      );
    }
    y = isFirst ? 90 : 62;
  };

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 46) {
      doc.addPage();
      drawHeader(false);
    }
  };

  const writeSectionHeading = (title: string) => {
    ensureSpace(34);
    y += 6;
    doc.setFillColor(241, 245, 249);
    doc.rect(marginX, y, contentWidth, 21, "F");
    doc.setFillColor(37, 99, 235);
    doc.rect(marginX, y, 3, 21, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(16, 42, 67);
    doc.text(safePdfText(title), marginX + 10, y + 14);
    y += 28;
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
      ensureSpace(lineHeight + 3);
      doc.text(line, x, y);
      y += lineHeight;
    }
  };

  drawHeader(true);

  // Selected Schemes overview cards side-by-side
  const colGap = 8;
  const colW = (contentWidth - colGap * (cols.length - 1)) / cols.length;
  const cardTitleLines = cols.map(
    (c) => doc.splitTextToSize(safePdfText(c.title), colW - 14) as string[]
  );
  const maxLines = Math.max(...cardTitleLines.map((l) => l.length), 2);
  const overviewH = 38 + maxLines * 12;
  ensureSpace(overviewH + 10);
  cols.forEach((c, i) => {
    const x = marginX + i * (colW + colGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(x, y, colW, overviewH, 5, 5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(37, 99, 235);
    doc.text(safePdfText(c.short_label.toUpperCase()), x + 8, y + 13);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(16, 42, 67);
    doc.text(cardTitleLines[i], x + 8, y + 26);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      safePdfText(c.is_state_scheme ? `State: ${c.state}` : "Central Government"),
      x + 8,
      y + overviewH - 8
    );
  });
  y += overviewH + 10;

  // Biggest differences
  if (comparison.biggest_differences.length > 0) {
    writeSectionHeading("Biggest Differences Between These Schemes");
    for (const diff of comparison.biggest_differences) {
      ensureSpace(24);
      writeWrapped(
        `${diff.label}: ${diff.summary}`,
        marginX + 6,
        contentWidth - 12,
        8.5,
        11.5,
        "normal",
        [30, 41, 59]
      );
      y += 3;
    }
  }

  // Purpose & Core Motive
  writeSectionHeading("Main Purpose & Benefits");
  for (const c of cols) {
    ensureSpace(46);
    writeWrapped(
      `${c.short_label}: ${c.title}`,
      marginX + 4,
      contentWidth - 8,
      9,
      12,
      "bold",
      [16, 42, 67]
    );
    writeWrapped(
      `Purpose: ${c.purpose.why_introduced}`,
      marginX + 10,
      contentWidth - 16,
      8.2,
      11,
      "normal",
      [51, 65, 85]
    );
    writeWrapped(
      `Benefit: ${c.benefit_amount || c.benefit_summary}`,
      marginX + 10,
      contentWidth - 16,
      8.2,
      11,
      "normal",
      [5, 120, 85]
    );
    writeWrapped(
      `Ministry / Dept: ${c.ministry}  |  Coverage: ${c.geographic_coverage}`,
      marginX + 10,
      contentWidth - 16,
      7.8,
      10.5,
      "normal",
      [100, 116, 139]
    );
    y += 5;
  }

  // Eligibility Matrix
  writeSectionHeading("Eligibility Comparison");
  const labelW = 104;
  const cellW = (contentWidth - labelW) / cols.length;
  // Header row
  ensureSpace(22);
  doc.setFillColor(226, 232, 240);
  doc.rect(marginX, y, contentWidth, 18, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(16, 42, 67);
  doc.text("Criterion", marginX + 6, y + 12);
  cols.forEach((c, i) => {
    doc.text(safePdfText(c.short_label), marginX + labelW + i * cellW + 6, y + 12);
  });
  y += 18;

  for (const row of comparison.eligibility_matrix) {
    const labelText = simpleLanguage ? row.simple_label : row.label;
    const cellTexts = row.cells.map((cell) => {
      const detail = simpleLanguage ? cell.simple_detail : cell.detail;
      return `${STATUS_LABELS[cell.status]}: ${detail}`;
    });
    const labelLines = doc.splitTextToSize(safePdfText(labelText), labelW - 10) as string[];
    const cellLinesArr = cellTexts.map(
      (t) => doc.splitTextToSize(safePdfText(t), cellW - 10) as string[]
    );
    const maxRowLines = Math.max(labelLines.length, ...cellLinesArr.map((l) => l.length));
    const rowH = Math.max(20, maxRowLines * 9.8 + 8);
    ensureSpace(rowH + 2);
    doc.setFillColor(row.differs ? 255 : 255, row.differs ? 251 : 255, row.differs ? 235 : 255);
    doc.setDrawColor(226, 232, 240);
    doc.rect(marginX, y, contentWidth, rowH, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.6);
    doc.setTextColor(15, 23, 42);
    doc.text(labelLines, marginX + 5, y + 11);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.3);
    doc.setTextColor(51, 65, 85);
    cellLinesArr.forEach((lines, ci) => {
      doc.text(lines, marginX + labelW + ci * cellW + 5, y + 11);
    });
    y += rowH;
  }

  // Required Documents Summary
  writeSectionHeading("Required Documents Comparison");
  const dc = comparison.documents_comparison;
  if (dc.common_all.length > 0) {
    writeWrapped(
      `Common documents needed by all compared schemes (${dc.common_all.length}):`,
      marginX + 4,
      contentWidth - 8,
      8.5,
      11.5,
      "bold",
      [5, 120, 85]
    );
    for (const g of dc.common_all) {
      writeWrapped(
        `- ${g.display_name}${g.has_different_conditions ? " [Different validity/format conditions apply]" : ""}`,
        marginX + 12,
        contentWidth - 18,
        8,
        11,
        "normal",
        [30, 41, 59]
      );
    }
    y += 4;
  }
  for (const uniq of dc.unique_by_scheme) {
    if (uniq.documents.length === 0) continue;
    writeWrapped(
      `Unique to ${uniq.short_label} (${uniq.title}):`,
      marginX + 4,
      contentWidth - 8,
      8.5,
      11.5,
      "bold",
      [16, 42, 67]
    );
    for (const d of uniq.documents) {
      writeWrapped(`- ${d.name} (${d.requirement_level})`, marginX + 12, contentWidth - 18, 8, 11);
    }
    y += 3;
  }

  // Application Process & Deadlines
  writeSectionHeading("Application Process & Deadlines");
  for (const c of cols) {
    ensureSpace(40);
    writeWrapped(
      `${c.short_label}: ${c.title}  [${c.application.mode_label}]`,
      marginX + 4,
      contentWidth - 8,
      8.8,
      11.5,
      "bold",
      [16, 42, 67]
    );
    c.application.steps.slice(0, 5).forEach((step, idx) => {
      writeWrapped(`${idx + 1}. ${step}`, marginX + 12, contentWidth - 18, 7.9, 10.5);
    });
    writeWrapped(
      `Deadlines: ${c.deadlines.status_note}`,
      marginX + 12,
      contentWidth - 18,
      7.9,
      10.5,
      "normal",
      [146, 64, 14]
    );
    y += 5;
  }

  // AI Analysis (if generated)
  if (aiAnalysis) {
    writeSectionHeading("AI Comparative Guidance (Neutral & Informational)");
    writeWrapped(aiAnalysis.overview, marginX + 4, contentWidth - 8, 8.3, 11.5);
    y += 4;
    for (const rec of aiAnalysis.recommendations_by_scheme) {
      writeWrapped(
        `${rec.short_label} (${rec.title}) may suit you better if:`,
        marginX + 4,
        contentWidth - 8,
        8.4,
        11.5,
        "bold",
        [37, 99, 235]
      );
      for (const s of rec.suits_you_if) {
        writeWrapped(`- ${s}`, marginX + 12, contentWidth - 18, 8, 10.8);
      }
      y += 2;
    }
    writeWrapped(
      `Final Understanding: ${aiAnalysis.final_understanding}`,
      marginX + 4,
      contentWidth - 8,
      8.3,
      11.5,
      "bold",
      [16, 42, 67]
    );
    y += 4;
  }

  // Compatibility Check (Separated decisions: Apply vs Receive Benefits)
  if (compatibility) {
    writeSectionHeading("Scheme Compatibility Check");
    if (compatibility.application_submission && compatibility.benefit_receipt) {
      writeWrapped(
        `Can I apply for both schemes? ${compatibility.application_submission.title}`,
        marginX + 4,
        contentWidth - 8,
        9,
        12,
        "bold",
        [16, 42, 67]
      );
      writeWrapped(compatibility.application_submission.explanation, marginX + 4, contentWidth - 8, 8.2, 11.2);
      y += 2;
      writeWrapped(
        `Can I receive benefits from both schemes? ${compatibility.benefit_receipt.title}`,
        marginX + 4,
        contentWidth - 8,
        9,
        12,
        "bold",
        [16, 42, 67]
      );
      writeWrapped(compatibility.benefit_receipt.explanation, marginX + 4, contentWidth - 8, 8.2, 11.2);
      if (compatibility.benefit_receipt.source_excerpt) {
        writeWrapped(
          `Excerpt: "${compatibility.benefit_receipt.source_excerpt}"`,
          marginX + 8,
          contentWidth - 16,
          7.6,
          10.5
        );
      }
      y += 3;
    } else {
      writeWrapped(
        `Outcome: ${compatibility.outcome_title}`,
        marginX + 4,
        contentWidth - 8,
        9,
        12,
        "bold",
        [16, 42, 67]
      );
      writeWrapped(compatibility.simple_explanation, marginX + 4, contentWidth - 8, 8.2, 11.2);
      y += 3;
    }
    for (const f of compatibility.factors) {
      writeWrapped(
        `- ${f.label}: ${f.detail}`,
        marginX + 10,
        contentWidth - 16,
        7.8,
        10.5,
        "normal",
        [51, 65, 85]
      );
    }
    y += 4;
  }

  // Balanced Final Recommendation (Single Source of Truth)
  if (balancedRecommendation) {
    writeSectionHeading("Balanced Final Recommendation");
    writeWrapped(balancedRecommendation.summary, marginX + 4, contentWidth - 8, 8.3, 11.5);
    y += 3;
    for (const rec of balancedRecommendation.by_scheme) {
      writeWrapped(
        `${rec.short_label} (${rec.title})`,
        marginX + 4,
        contentWidth - 8,
        8.4,
        11.2,
        "bold",
        [37, 99, 235]
      );
      writeWrapped(`Best when: ${rec.best_when}`, marginX + 12, contentWidth - 18, 7.9, 10.6);
      writeWrapped(`Key check: ${rec.key_check}`, marginX + 12, contentWidth - 18, 7.9, 10.6, "normal", [146, 64, 14]);
      y += 2;
    }
    y += 4;
  }

  // Official Source Links
  writeSectionHeading("Official Government Sources & Portals");
  for (const c of cols) {
    writeWrapped(
      `${c.short_label} (${c.title}): ${c.apply_url || c.source_url || "Verify on official portal"}`,
      marginX + 4,
      contentWidth - 8,
      8,
      11,
      "normal",
      [37, 99, 235]
    );
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 30, pageWidth - marginX, pageHeight - 30);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      "SchemeSaathi Comparator  |  Always confirm final eligibility & deadlines on official .gov.in / .nic.in portals.",
      marginX,
      pageHeight - 17
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 17, { align: "right" });
  }

  const slugName = cols
    .map((c) => c.slug.replace(/[^a-z0-9]/gi, "").slice(0, 12))
    .join("-vs-");
  doc.save(`schemesaathi-comparison-${slugName}.pdf`);
}
