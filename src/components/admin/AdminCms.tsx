import {
  Eye,
  History,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Save,
  Send,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { PublicCmsContent, User } from "../../types";
import { formatDateTime, hasRole, SectionHeader } from "./adminShared";

interface CmsVersion {
  id: string;
  admin_email: string;
  note: string;
  created_at: string;
}

export function AdminCms({
  user,
  onToast,
  onSiteChanged,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
  onSiteChanged: () => void;
}) {
  const canEdit = hasRole(user, "content_manager");
  const [content, setContent] = useState<PublicCmsContent | null>(null);
  const [versions, setVersions] = useState<CmsVersion[]>([]);
  const [hasDraft, setHasDraft] = useState(false);
  const [tab, setTab] = useState<"hero" | "sections" | "faqs" | "banners" | "legal" | "media" | "versions">("hero");
  const [publishNote, setPublishNote] = useState("");
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{
        published: PublicCmsContent;
        draft: PublicCmsContent | null;
        versions: CmsVersion[];
      }>("/api/admin/cms");
      setContent(res.draft || res.published);
      setHasDraft(Boolean(res.draft));
      setVersions(res.versions || []);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load CMS content.");
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveDraft = async () => {
    if (!content) return;
    setSaving(true);
    try {
      await apiFetch("/api/admin/cms/draft", {
        method: "PUT",
        body: JSON.stringify({ content }),
      });
      setHasDraft(true);
      onToast("success", "Draft saved. Preview changes before publishing.");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to save draft.");
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    if (!content) return;
    setSaving(true);
    try {
      await apiFetch("/api/admin/cms/publish", {
        method: "POST",
        body: JSON.stringify({ content, note: publishNote.trim() || "Published via Super Admin CMS" }),
      });
      setHasDraft(false);
      setPublishNote("");
      onToast("success", "Website content published live.");
      onSiteChanged();
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to publish content.");
    } finally {
      setSaving(false);
    }
  };

  const restoreVersion = async (id: string) => {
    try {
      await apiFetch(`/api/admin/cms/versions/${encodeURIComponent(id)}/restore`, {
        method: "POST",
      });
      onToast("success", "CMS version restored and published live.");
      onSiteChanged();
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to restore version.");
    }
  };

  const uploadMedia = async (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiFetch<{ asset: { id: string; label: string; url: string; mime_type: string; uploaded_at: string } }>(
          "/api/admin/cms/media",
          {
            method: "POST",
            body: JSON.stringify({ label: file.name, data_url: String(reader.result || "") }),
          }
        );
        setContent((prev) =>
          prev ? { ...prev, media_assets: [res.asset, ...(prev.media_assets || [])] } : prev
        );
        onToast("success", `Uploaded "${file.name}". Copy URL to use in banners.`);
      } catch (err) {
        onToast("error", err instanceof Error ? err.message : "Image upload failed.");
      }
    };
    reader.readAsDataURL(file);
  };

  if (!content) {
    return <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />;
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Website Content Management (CMS)"
        subtitle="Update homepage headlines, sections, FAQs, banners, navigation labels, policies, and footer without changing code."
        actions={
          <>
            {hasDraft ? (
              <span className="rounded bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                Unpublished Draft
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => setPreview((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Eye className="h-3.5 w-3.5" /> {preview ? "Edit Mode" : "Preview"}
            </button>
            <button
              type="button"
              disabled={!canEdit || saving}
              onClick={() => void saveDraft()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-100 disabled:opacity-40"
            >
              <Save className="h-3.5 w-3.5" /> Save Draft
            </button>
            <button
              type="button"
              disabled={!canEdit || saving}
              onClick={() => void publish()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" /> Publish Live
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["hero", "Hero & Intro"],
            ["sections", "About, Nav & Footer"],
            ["faqs", `FAQs (${content.faqs.length})`],
            ["banners", `Banners (${content.banners.length})`],
            ["legal", "Privacy & Terms"],
            ["media", "Media Library"],
            ["versions", "Version History"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${tab === id ? "bg-[#102A43] text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
          >
            {label}
          </button>
        ))}
        <input
          value={publishNote}
          onChange={(e) => setPublishNote(e.target.value)}
          placeholder="Version note (optional)..."
          className="ml-auto w-56 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
        />
      </div>

      {preview ? (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
          <div className="rounded-xl bg-[#102A43] p-6 text-white">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#F59E0B]">{content.tagline}</p>
            <h3 className="mt-2 text-2xl font-bold">
              {content.hero_heading}{" "}
              <span className="text-amber-300">{content.hero_highlight}</span>
            </h3>
            <p className="mt-2 max-w-2xl text-sm text-slate-200">{content.intro_text}</p>
          </div>
          {content.important_notice ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              {content.important_notice}
            </div>
          ) : null}
          <div>
            <h4 className="font-bold text-[#102A43]">{content.about_title}</h4>
            <p className="mt-1 text-sm text-slate-600">{content.about_body}</p>
          </div>
          <div className="border-t border-slate-200 pt-3 text-xs text-slate-500">
            Footer: {content.footer_text} · Contact: {content.contact_email} {content.contact_phone}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          {tab === "hero" ? (
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Hero Heading</label>
                <input
                  value={content.hero_heading}
                  onChange={(e) => setContent({ ...content, hero_heading: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Hero Highlight Text</label>
                <input
                  value={content.hero_highlight}
                  onChange={(e) => setContent({ ...content, hero_highlight: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">Tagline</label>
                <input
                  value={content.tagline}
                  onChange={(e) => setContent({ ...content, tagline: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">Introduction Text</label>
                <textarea
                  rows={3}
                  value={content.intro_text}
                  onChange={(e) => setContent({ ...content, intro_text: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Tutorial Video Section Title</label>
                <input
                  value={content.tutorial_title}
                  onChange={(e) => setContent({ ...content, tutorial_title: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Important Public Notice</label>
                <input
                  value={content.important_notice}
                  onChange={(e) => setContent({ ...content, important_notice: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">Tutorial Description</label>
                <textarea
                  rows={2}
                  value={content.tutorial_description}
                  onChange={(e) => setContent({ ...content, tutorial_description: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          ) : null}

          {tab === "sections" ? (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">About Section Title</label>
                  <input value={content.about_title} onChange={(e) => setContent({ ...content, about_title: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Contact Email</label>
                  <input value={content.contact_email} onChange={(e) => setContent({ ...content, contact_email: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">About Body</label>
                  <textarea rows={3} value={content.about_body} onChange={(e) => setContent({ ...content, about_body: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Contact Phone</label>
                  <input value={content.contact_phone} onChange={(e) => setContent({ ...content, contact_phone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Address / Office</label>
                  <input value={content.contact_address} onChange={(e) => setContent({ ...content, contact_address: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">Footer Text</label>
                  <textarea rows={2} value={content.footer_text} onChange={(e) => setContent({ ...content, footer_text: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
              </div>
              <div className="border-t border-slate-200 pt-4">
                <p className="mb-2 text-xs font-semibold text-slate-600">Navigation Menu Labels</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {["discover", "browse", "assistant", "checklist", "comparator", "vault", "reminders", "profile"].map((key) => (
                    <div key={key}>
                      <label className="mb-1 block text-[11px] uppercase text-slate-500">{key}</label>
                      <input
                        value={content.nav_labels?.[key] || ""}
                        onChange={(e) =>
                          setContent({
                            ...content,
                            nav_labels: { ...(content.nav_labels || {}), [key]: e.target.value },
                          })
                        }
                        placeholder={`Default (${key})`}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {tab === "faqs" ? (
            <div className="space-y-3">
              {content.faqs.map((faq, idx) => (
                <div key={faq.id || idx} className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      value={faq.question}
                      onChange={(e) => {
                        const next = [...content.faqs];
                        next[idx] = { ...faq, question: e.target.value };
                        setContent({ ...content, faqs: next });
                      }}
                      placeholder="Question"
                      className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                    />
                    <button
                      type="button"
                      onClick={() => setContent({ ...content, faqs: content.faqs.filter((_, i) => i !== idx) })}
                      className="rounded p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={faq.answer}
                    onChange={(e) => {
                      const next = [...content.faqs];
                      next[idx] = { ...faq, answer: e.target.value };
                      setContent({ ...content, faqs: next });
                    }}
                    placeholder="Answer"
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setContent({
                    ...content,
                    faqs: [...content.faqs, { id: `faq-${Date.now()}`, question: "", answer: "" }],
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" /> Add FAQ
              </button>
            </div>
          ) : null}

          {tab === "banners" ? (
            <div className="space-y-3">
              {content.banners.map((b, idx) => (
                <div key={b.id || idx} className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-2">
                  <input value={b.title} onChange={(e) => { const n = [...content.banners]; n[idx] = { ...b, title: e.target.value }; setContent({ ...content, banners: n }); }} placeholder="Banner title" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                  <input value={b.subtitle} onChange={(e) => { const n = [...content.banners]; n[idx] = { ...b, subtitle: e.target.value }; setContent({ ...content, banners: n }); }} placeholder="Subtitle" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                  <input value={b.cta_label} onChange={(e) => { const n = [...content.banners]; n[idx] = { ...b, cta_label: e.target.value }; setContent({ ...content, banners: n }); }} placeholder="Button label" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                  <input value={b.cta_url} onChange={(e) => { const n = [...content.banners]; n[idx] = { ...b, cta_url: e.target.value }; setContent({ ...content, banners: n }); }} placeholder="Button URL (https://...)" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                  <input value={b.image_url || ""} onChange={(e) => { const n = [...content.banners]; n[idx] = { ...b, image_url: e.target.value }; setContent({ ...content, banners: n }); }} placeholder="Image URL (/api/cms/media/...)" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs text-slate-700">
                      <input type="checkbox" checked={b.active} onChange={(e) => { const n = [...content.banners]; n[idx] = { ...b, active: e.target.checked }; setContent({ ...content, banners: n }); }} />
                      Active
                    </label>
                    <button type="button" onClick={() => setContent({ ...content, banners: content.banners.filter((_, i) => i !== idx) })} className="rounded p-1.5 text-red-600 hover:bg-red-50">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setContent({
                    ...content,
                    banners: [...content.banners, { id: `bn-${Date.now()}`, title: "", subtitle: "", cta_label: "", cta_url: "", active: true }],
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" /> Add Banner
              </button>
            </div>
          ) : null}

          {tab === "legal" ? (
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Privacy Policy</label>
                <textarea rows={6} value={content.privacy_policy} onChange={(e) => setContent({ ...content, privacy_policy: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Terms & Conditions</label>
                <textarea rows={6} value={content.terms_conditions} onChange={(e) => setContent({ ...content, terms_conditions: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>
          ) : null}

          {tab === "media" ? (
            <div className="space-y-4">
              <label className={`inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#102A43] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 ${!canEdit ? "pointer-events-none opacity-40" : ""}`}>
                <ImageIcon className="h-4 w-4" />
                Upload Image (PNG, JPEG, WebP, GIF — max 6 MB)
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => void uploadMedia(e.target.files?.[0] || null)} />
              </label>
              {(content.media_assets || []).length === 0 ? (
                <p className="text-xs text-slate-500">No CMS images uploaded yet.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {content.media_assets.map((asset) => (
                    <div key={asset.id} className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                      <img src={asset.url} alt={asset.label} className="h-32 w-full object-cover" />
                      <div className="p-2.5 text-xs">
                        <p className="truncate font-semibold text-[#102A43]">{asset.label}</p>
                        <p className="truncate font-mono text-[10px] text-slate-500">{asset.url}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {tab === "versions" ? (
            <div className="divide-y divide-slate-100">
              {versions.length === 0 ? (
                <p className="text-xs text-slate-500">No published CMS revisions yet.</p>
              ) : (
                versions.map((v) => (
                  <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                    <div>
                      <p className="flex items-center gap-1.5 font-semibold text-[#102A43]">
                        <History className="h-3.5 w-3.5 text-slate-400" />
                        {v.note}
                      </p>
                      <p className="text-slate-500">{v.admin_email} · {formatDateTime(v.created_at)}</p>
                    </div>
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => void restoreVersion(v.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-[#2563EB] hover:bg-blue-100"
                      >
                        <RotateCcw className="h-3 w-3" /> Restore
                      </button>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
