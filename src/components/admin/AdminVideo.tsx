import {
  AlertTriangle,
  Image as ImageIcon,
  Pause,
  Play,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, getAuthHeaders } from "../../api";
import type { IntroMediaInfo, User } from "../../types";
import {
  ConfirmDialog,
  formatBytes,
  formatDateTime,
  hasRole,
  SectionHeader,
} from "./adminShared";

interface VideoHistoryItem extends IntroMediaInfo {
  id: string;
}

interface PendingUploadSession {
  id: string;
  filename: string;
  mime_type: string;
  total_size: number;
  received_bytes: number;
  status: string;
  updated_at: string;
}

interface AdminVideoPayload {
  intro_media: (IntroMediaInfo & { id?: string; thumbnail_stored_name?: string }) | null;
  history: VideoHistoryItem[];
  pending_uploads: PendingUploadSession[];
  max_size_bytes: number;
  chunk_size_bytes: number;
  storage_note: string;
}

export function AdminVideo({
  user,
  onToast,
  onIntroVideoChanged,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
  onIntroVideoChanged: () => void;
}) {
  const canEdit = hasRole(user, "content_manager");
  const [data, setData] = useState<AdminVideoPayload | null>(null);
  const [title, setTitle] = useState("How to use SchemeSaathi");
  const [description, setDescription] = useState("");
  const [autoplay, setAutoplay] = useState(false);
  const [loop, setLoop] = useState(false);
  const [muted, setMuted] = useState(true);
  const [visible, setVisible] = useState(true);
  const [savingMeta, setSavingMeta] = useState(false);

  // Resumable upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadId, setUploadId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [paused, setPaused] = useState(false);
  const [progressBytes, setProgressBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [speedBps, setSpeedBps] = useState(0);
  const pausedRef = useRef(false);
  const cancelledRef = useRef(false);

  const [confirmRemove, setConfirmRemove] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<AdminVideoPayload>("/api/admin/media/intro");
      setData(res);
      if (res.intro_media) {
        setTitle(res.intro_media.title || "How to use SchemeSaathi");
        setDescription(res.intro_media.description || "");
        setAutoplay(Boolean(res.intro_media.autoplay));
        setLoop(Boolean(res.intro_media.loop));
        setMuted(res.intro_media.muted !== false);
        setVisible(res.intro_media.visible !== false);
      }
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load video manager.");
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const startChunkedUpload = async (file: File, existingSession?: PendingUploadSession) => {
    const chunkSize = data?.chunk_size_bytes || 5 * 1024 * 1024;
    if (data && file.size > data.max_size_bytes) {
      onToast("error", `File exceeds maximum allowed size (${formatBytes(data.max_size_bytes)}).`);
      return;
    }

    setUploading(true);
    setPaused(false);
    pausedRef.current = false;
    cancelledRef.current = false;
    setTotalBytes(file.size);

    try {
      let sessionId = existingSession?.id || null;
      let offset = existingSession?.received_bytes || 0;

      if (!sessionId) {
        const init = await apiFetch<{ upload_id: string; received_bytes: number }>(
          "/api/admin/media/intro/upload/init",
          {
            method: "POST",
            body: JSON.stringify({
              filename: file.name,
              mime_type: file.type || "video/mp4",
              total_size: file.size,
              title,
              description,
            }),
          }
        );
        sessionId = init.upload_id;
        offset = init.received_bytes || 0;
      } else {
        const st = await apiFetch<{ received_bytes: number }>(
          `/api/admin/media/intro/upload/${encodeURIComponent(sessionId)}/status`
        );
        offset = st.received_bytes || 0;
      }

      setUploadId(sessionId);
      setProgressBytes(offset);
      const startedAt = Date.now();
      const startedOffset = offset;

      while (offset < file.size) {
        if (cancelledRef.current) {
          await apiFetch(`/api/admin/media/intro/upload/${encodeURIComponent(sessionId)}`, {
            method: "DELETE",
          }).catch(() => {});
          setUploadId(null);
          setProgressBytes(0);
          onToast("info", "Video upload cancelled.");
          void load();
          return;
        }
        if (pausedRef.current) {
          setPaused(true);
          onToast("info", `Upload paused at ${formatBytes(offset)}. You can resume anytime.`);
          void load();
          return;
        }

        const end = Math.min(offset + chunkSize, file.size);
        const chunk = file.slice(offset, end);
        const res = await fetch(
          `/api/admin/media/intro/upload/${encodeURIComponent(sessionId)}/chunk`,
          {
            method: "PUT",
            credentials: "include",
            headers: {
              ...getAuthHeaders(),
              "Content-Type": "application/octet-stream",
              "x-upload-offset": String(offset),
            },
            body: chunk,
          }
        );
        const payload = (await res.json().catch(() => ({}))) as {
          received_bytes?: number;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(payload.error || `Chunk upload failed (${res.status})`);
        }
        offset = payload.received_bytes ?? end;
        setProgressBytes(offset);
        const elapsedSec = Math.max(0.25, (Date.now() - startedAt) / 1000);
        setSpeedBps((offset - startedOffset) / elapsedSec);
      }

      await apiFetch(`/api/admin/media/intro/upload/${encodeURIComponent(sessionId)}/complete`, {
        method: "POST",
        body: JSON.stringify({
          title,
          description,
          autoplay,
          loop,
          muted,
          visible,
        }),
      });
      setUploadId(null);
      setSelectedFile(null);
      setProgressBytes(0);
      setSpeedBps(0);
      onToast("success", "Homepage video uploaded and published.");
      onIntroVideoChanged();
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Upload failed. You can resume from the last chunk.");
      void load();
    } finally {
      setUploading(false);
    }
  };

  const handleSaveMetadata = async () => {
    setSavingMeta(true);
    try {
      await apiFetch("/api/admin/media/intro/settings", {
        method: "PUT",
        body: JSON.stringify({ title, description, autoplay, loop, muted, visible }),
      });
      onToast("success", "Video metadata and playback controls saved.");
      onIntroVideoChanged();
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to save metadata.");
    } finally {
      setSavingMeta(false);
    }
  };

  const handleThumbnailUpload = async (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await apiFetch("/api/admin/media/intro/thumbnail", {
          method: "POST",
          body: JSON.stringify({ data_url: String(reader.result || "") }),
        });
        onToast("success", "Thumbnail image updated.");
        onIntroVideoChanged();
        void load();
      } catch (err) {
        onToast("error", err instanceof Error ? err.message : "Thumbnail upload failed.");
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRestore = async (id: string) => {
    try {
      await apiFetch(`/api/admin/media/intro/restore/${encodeURIComponent(id)}`, {
        method: "POST",
      });
      onToast("success", "Previous video version restored.");
      onIntroVideoChanged();
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to restore video.");
    }
  };

  const handleDeleteVideo = async () => {
    setConfirmRemove(false);
    try {
      await apiFetch("/api/admin/media/intro", { method: "DELETE" });
      onToast("success", "Homepage video removed.");
      onIntroVideoChanged();
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to remove video.");
    }
  };

  const handleCancelPending = async (id: string) => {
    try {
      await apiFetch(`/api/admin/media/intro/upload/${encodeURIComponent(id)}`, { method: "DELETE" });
      onToast("info", "Incomplete upload session cleared.");
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to clear session.");
    }
  };

  const pct = totalBytes > 0 ? Math.min(100, Math.round((progressBytes / totalBytes) * 100)) : 0;
  const etaSec = speedBps > 0 && totalBytes > progressBytes ? Math.round((totalBytes - progressBytes) / speedBps) : null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Homepage and Media Management"
        subtitle="Upload, preview, replace, and control the tutorial video shown on the SchemeSaathi homepage (resumable 5 MB chunk uploads up to 5 GB)."
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <p>
          {data?.storage_note ||
            "Preview container disk is ephemeral. Resumable chunked uploads up to 5 GB are supported; for permanent multi-GB production hosting, attach Cloud Storage."}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Uploader */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-[#102A43]">Upload / Replace Video (Up to 5 GB)</h3>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center transition hover:border-[#2563EB]">
            <Upload className="h-7 w-7 text-[#2563EB]" />
            <span className="mt-2 text-sm font-semibold text-[#102A43]">
              {selectedFile ? selectedFile.name : "Select MP4, WebM, MOV, OGG, or MKV"}
            </span>
            <span className="mt-1 text-xs text-slate-500">
              {selectedFile
                ? `${formatBytes(selectedFile.size)} · ready for chunked upload`
                : "Resumable 5 MB chunks · supports pause & resume"}
            </span>
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime,video/ogg,video/x-matroska"
              className="hidden"
              disabled={!canEdit || uploading}
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            />
          </label>

          {uploading || paused ? (
            <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/60 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#102A43]">
                <span>{paused ? "Paused" : "Uploading..."} {pct}%</span>
                <span>
                  {formatBytes(progressBytes)} / {formatBytes(totalBytes)}
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-blue-100">
                <div
                  className="h-full rounded-full bg-[#2563EB] transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-600">
                <span>
                  {speedBps > 0 ? `${formatBytes(speedBps)}/s` : "Calculating speed..."}
                  {etaSec !== null ? ` · ETA ${etaSec}s` : ""}
                </span>
                <div className="flex items-center gap-2">
                  {!paused ? (
                    <button
                      type="button"
                      onClick={() => { pausedRef.current = true; }}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700"
                    >
                      <Pause className="h-3 w-3" /> Pause
                    </button>
                  ) : selectedFile && uploadId ? (
                    <button
                      type="button"
                      onClick={() =>
                        void startChunkedUpload(selectedFile, {
                          id: uploadId,
                          filename: selectedFile.name,
                          mime_type: selectedFile.type,
                          total_size: selectedFile.size,
                          received_bytes: progressBytes,
                          status: "uploading",
                          updated_at: new Date().toISOString(),
                        })
                      }
                      className="inline-flex items-center gap-1 rounded bg-[#2563EB] px-2.5 py-1 font-medium text-white"
                    >
                      <Play className="h-3 w-3" /> Resume
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => { cancelledRef.current = true; pausedRef.current = false; }}
                    className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2.5 py-1 font-medium text-red-700"
                  >
                    <X className="h-3 w-3" /> Cancel
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          <button
            type="button"
            disabled={!canEdit || !selectedFile || uploading}
            onClick={() => selectedFile && void startChunkedUpload(selectedFile)}
            className="w-full rounded-lg bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
          >
            {uploading ? "Uploading chunks..." : "Start Resumable Upload"}
          </button>

          {data && data.pending_uploads.length > 0 ? (
            <div className="border-t border-slate-100 pt-3">
              <p className="mb-2 text-xs font-semibold text-slate-600">Incomplete Upload Sessions</p>
              {data.pending_uploads.map((sess) => (
                <div key={sess.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 p-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#102A43]">{sess.filename}</p>
                    <p className="text-[11px] text-slate-500">
                      {formatBytes(sess.received_bytes)} / {formatBytes(sess.total_size)} saved
                    </p>
                  </div>
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => void handleCancelPending(sess.id)}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-red-50 hover:text-red-700"
                    >
                      Clear
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {/* Current video preview & controls */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#102A43]">Active Video & Playback Settings</h3>
            {data?.intro_media && canEdit ? (
              <button
                type="button"
                onClick={() => setConfirmRemove(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove Video
              </button>
            ) : null}
          </div>

          {data?.intro_media ? (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
              <video
                src={`/api/media/intro?v=${encodeURIComponent(data.intro_media.uploaded_at)}`}
                poster={
                  data.intro_media.thumbnail_stored_name
                    ? `/api/media/intro/thumbnail?v=${encodeURIComponent(data.intro_media.uploaded_at)}`
                    : undefined
                }
                controls
                muted={muted}
                loop={loop}
                className="max-h-56 w-full object-contain"
              />
              <div className="flex items-center justify-between bg-slate-800 px-3 py-2 text-[11px] text-slate-300">
                <span className="truncate">{data.intro_media.filename}</span>
                <span>{formatBytes(data.intro_media.size_bytes)}</span>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
              No intro video is currently published on the homepage.
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Video Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
                Visible on homepage
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                <input type="checkbox" checked={autoplay} onChange={(e) => setAutoplay(e.target.checked)} />
                Autoplay
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />
                Loop playback
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                <input type="checkbox" checked={muted} onChange={(e) => setMuted(e.target.checked)} />
                Muted by default
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!canEdit || !data?.intro_media || savingMeta}
                onClick={() => void handleSaveMetadata()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#102A43] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" />
                {savingMeta ? "Saving..." : "Save Settings"}
              </button>
              <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${!canEdit || !data?.intro_media ? "pointer-events-none opacity-40" : ""}`}>
                <ImageIcon className="h-3.5 w-3.5" />
                Upload Thumbnail
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => void handleThumbnailUpload(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Version history */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="mb-3 text-sm font-bold text-[#102A43]">Previous Video Versions</h3>
        {!data || data.history.length === 0 ? (
          <p className="text-xs text-slate-500">No archived video versions yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.history.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-[#102A43]">{item.title || item.filename}</p>
                  <p className="text-slate-500">
                    {item.filename} · {formatBytes(item.size_bytes)} · {formatDateTime(item.uploaded_at)}
                  </p>
                </div>
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() => void handleRestore(item.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-[#2563EB] hover:bg-blue-100"
                  >
                    <RotateCcw className="h-3 w-3" /> Restore
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmRemove}
        title="Remove Homepage Video"
        message="Remove the active intro video from the homepage and delete it from local disk? This cannot be undone."
        confirmLabel="Remove Video"
        danger
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() => void handleDeleteVideo()}
      />
    </div>
  );
}
