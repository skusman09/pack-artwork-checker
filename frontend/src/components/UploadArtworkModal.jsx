import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { SelectMenu } from './ui/SelectMenu';
import { useToast } from './ui/ToastProvider';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/jpg'];

export function UploadArtworkModal({
  isOpen,
  onClose,
  onUploaded,
  existingArtwork = null, // { artwork_code, product_code, title, next_version_number }
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const fileInputRef = useRef(null);
  const isNewVersion = Boolean(existingArtwork);

  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productCode, setProductCode] = useState('');
  const [artworkCode, setArtworkCode] = useState('');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [imageDims, setImageDims] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const existingArtworkCode = existingArtwork?.artwork_code || '';
  const existingProductCode = existingArtwork?.product_code || '';
  const existingTitle = existingArtwork?.title || '';

  const productOptions = useMemo(
    () =>
      products.map((p) => ({
        value: p.product_code,
        code: p.product_code,
        label: p.product_name,
        meta: [
          p.net_quantity,
          p.mrp_inr != null ? `₹${Number(p.mrp_inr)}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
      })),
    [products],
  );

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setFile(null);
    setPreviewUrl('');
    setImageDims(null);
    setSubmitting(false);

    if (isNewVersion) {
      setProductCode(existingProductCode);
      setArtworkCode(existingArtworkCode);
      setTitle(existingTitle);
      return;
    }

    setArtworkCode('');
    setTitle('');
    setLoadingProducts(true);
    api
      .listProducts()
      .then((list) => {
        setProducts(list || []);
        if (list?.length) {
          setProductCode((prev) => prev || list[0].product_code);
        }
      })
      .catch((err) => {
        setError(err?.message || 'Failed to load product catalog.');
      })
      .finally(() => setLoadingProducts(false));
  }, [isOpen, isNewVersion, existingArtworkCode, existingProductCode, existingTitle]);

  // Revoke object URL on change/unmount.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Escape-to-close + lock background scroll while modal is open.
  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !submitting) onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  function clearFile() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl('');
    setImageDims(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function selectFile(candidate) {
    setError('');
    if (!candidate) return;
    if (!ALLOWED_TYPES.includes(candidate.type)) {
      setError('Please upload a PNG or JPG artwork image.');
      return;
    }
    if (candidate.size > MAX_FILE_SIZE_BYTES) {
      setError('File exceeds the 10 MB size limit.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(candidate);
    setImageDims(null);
    const nextUrl = URL.createObjectURL(candidate);
    setPreviewUrl(nextUrl);

    const probe = new Image();
    probe.onload = () => {
      setImageDims({ width: probe.naturalWidth, height: probe.naturalHeight });
    };
    probe.src = nextUrl;
  }

  function handleDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const dropped = e.dataTransfer?.files?.[0];
    if (dropped) selectFile(dropped);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!productCode) {
      setError('Please select a Product SKU.');
      return;
    }
    if (!file) {
      setError('Please attach a PNG or JPG artwork file.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('product_code', productCode);
    if (artworkCode.trim()) formData.append('artwork_code', artworkCode.trim());
    if (title.trim()) formData.append('title', title.trim());
    formData.append('run_check', 'true');

    setSubmitting(true);
    try {
      const result = await api.uploadArtwork(formData);
      toast.success(
        isNewVersion
          ? `Uploaded ${result?.artwork_code} v${result?.version_number} and completed check.`
          : `Uploaded ${result?.artwork_code} v1 and queued for Step 1 review.`,
      );
      if (onUploaded) onUploaded(result);
      onClose();
      if (result?.artwork_code) {
        navigate(`/artworks/${encodeURIComponent(result.artwork_code)}`);
      }
    } catch (err) {
      const message = err?.message || 'Upload failed. Please check the file and try again.';
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-xl border border-line bg-surface shadow-popover"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-surface px-5 py-4 sm:px-6">
          <div>
            <h2 id="upload-modal-title" className="text-base font-semibold text-ink">
              {isNewVersion
                ? `Upload Revision v${existingArtwork.next_version_number}`
                : 'Upload New Artwork'}
            </h2>
            <p className="mt-0.5 text-xs text-ink-secondary">
              {isNewVersion
                ? `Approvals will restart cleanly at Step 1 (Design Lead).`
                : 'Attach a dual-panel pack artwork (PNG/JPG, ≤10 MB) to run automated compliance checks.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-5 sm:px-6">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {isNewVersion ? (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-line bg-surface-muted/55 p-3 text-xs">
              <div>
                <div className="font-medium text-ink-muted">Artwork Code</div>
                <div className="mt-0.5 font-mono font-semibold text-ink">
                  {existingArtwork.artwork_code}
                </div>
              </div>
              <div>
                <div className="font-medium text-ink-muted">Product SKU (locked)</div>
                <div className="mt-0.5 font-mono font-semibold text-ink">
                  {existingArtwork.product_code}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  id="upload-product-sku-label"
                  htmlFor="upload-product-sku"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Product SKU <span className="text-rose-600 dark:text-rose-400">*</span>
                </label>
                <SelectMenu
                  id="upload-product-sku"
                  value={productCode}
                  onChange={setProductCode}
                  options={productOptions}
                  disabled={loadingProducts || submitting || productOptions.length === 0}
                  placeholder={
                    loadingProducts ? 'Loading products…' : 'No products available'
                  }
                  ariaLabelledBy="upload-product-sku-label"
                  size="md"
                  className="mt-1"
                />
              </div>

              <div>
                <label
                  htmlFor="upload-artwork-code"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Artwork Code <span className="font-normal text-ink-muted">(optional)</span>
                </label>
                <input
                  id="upload-artwork-code"
                  type="text"
                  value={artworkCode}
                  onChange={(e) => setArtworkCode(e.target.value)}
                  disabled={submitting}
                  placeholder="e.g. A13"
                  className="mt-1 block w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10"
                />
              </div>

              <div>
                <label
                  htmlFor="upload-title"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Title <span className="font-normal text-ink-muted">(optional)</span>
                </label>
                <input
                  id="upload-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  disabled={submitting}
                  placeholder="e.g. Launch Pack Artwork"
                  className="mt-1 block w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10"
                />
              </div>
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-secondary">
                Artwork Image (PNG / JPG, ≤10 MB){' '}
                <span className="text-rose-600 dark:text-rose-400">*</span>
              </span>
              {file && !submitting && (
                <button
                  type="button"
                  onClick={clearFile}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted transition-colors hover:text-rose-600 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3 w-3" />
                  Remove
                </button>
              )}
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => !submitting && fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !submitting) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              role="button"
              tabIndex={0}
              aria-label="Choose artwork PNG or JPG image"
              className={`cursor-pointer rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
                dragActive
                  ? 'border-ink bg-surface-muted'
                  : file
                    ? 'border-emerald-300 bg-emerald-50/40 dark:border-emerald-800 dark:bg-emerald-950/20'
                    : 'border-line-strong bg-surface-muted/45 hover:border-ink-muted'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={(e) => selectFile(e.target.files?.[0])}
                disabled={submitting}
              />

              {previewUrl ? (
                <div className="space-y-2.5">
                  <div className="mx-auto inline-block max-w-full overflow-hidden rounded-lg border border-line bg-white p-1">
                    <img
                      src={previewUrl}
                      alt="Artwork upload preview"
                      className="max-h-40 w-auto max-w-full rounded object-contain sm:max-h-44"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs">
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="max-w-[220px] truncate">{file.name}</span>
                    </span>
                    <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                      {(file.size / 1024 / 1024).toFixed(2)} MB
                      {imageDims ? ` · ${imageDims.width}×${imageDims.height}px` : ''}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="py-5">
                  <ImagePlus className="mx-auto h-8 w-8 text-ink-muted" />
                  <p className="mt-2 text-sm font-medium text-ink">
                    Drag &amp; drop artwork here, or click to browse
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    PNG or JPG up to 10 MB · Press Esc to cancel
                  </p>
                </div>
              )}
            </div>
          </div>

          {submitting && (
            <div className="space-y-2 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-3 text-xs text-sky-900 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-200">
              <p className="font-medium">
                Uploading artwork &amp; running automated OCR + rule checks…
              </p>
              <div
                role="progressbar"
                aria-label="Upload and compliance check in progress"
                className="h-1.5 w-full overflow-hidden rounded-full bg-sky-200/70 dark:bg-sky-900/60"
              >
                <div className="h-full w-1/3 rounded-full bg-sky-600 animate-indeterminate-bar dark:bg-sky-400" />
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[40px] rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-muted hover:text-ink disabled:opacity-50 sm:min-h-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !file}
              className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg shadow-card transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-0"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              {submitting
                ? 'Uploading & Checking…'
                : isNewVersion
                  ? `Upload v${existingArtwork.next_version_number}`
                  : 'Upload & Run Check'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
