import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ImagePlus, Loader2, Upload, X } from 'lucide-react';
import { api } from '../lib/api';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/jpg'];

export function UploadArtworkModal({
  isOpen,
  onClose,
  onUploaded,
  existingArtwork = null, // { artwork_code, product_code, title, next_version_number }
}) {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const isNewVersion = Boolean(existingArtwork);

  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productCode, setProductCode] = useState('');
  const [artworkCode, setArtworkCode] = useState('');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setFile(null);
    setPreviewUrl('');
    setSubmitting(false);

    if (isNewVersion) {
      setProductCode(existingArtwork.product_code || '');
      setArtworkCode(existingArtwork.artwork_code || '');
      setTitle(existingArtwork.title || '');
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
  }, [isOpen, isNewVersion, existingArtwork]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!isOpen) return null;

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
    setPreviewUrl(URL.createObjectURL(candidate));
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
      if (onUploaded) onUploaded(result);
      onClose();
      if (result?.artwork_code) {
        navigate(`/artworks/${encodeURIComponent(result.artwork_code)}`);
      }
    } catch (err) {
      setError(err?.message || 'Upload failed. Please check the file and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="upload-modal-title" className="text-base font-bold text-slate-900">
              {isNewVersion
                ? `Upload Version v${existingArtwork.next_version_number}`
                : 'Upload New Artwork'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isNewVersion
                ? `Uploading Version v${existingArtwork.next_version_number} — approvals will restart at Step 1 (Design Lead)`
                : 'Attach a dual-panel pack artwork (PNG/JPG, ≤10 MB) to run automated OCR & AI compliance checks.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {isNewVersion ? (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div>
                <div className="font-medium text-slate-500">Artwork Code</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-900">
                  {existingArtwork.artwork_code}
                </div>
              </div>
              <div>
                <div className="font-medium text-slate-500">Product SKU</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-900">
                  {existingArtwork.product_code}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Product SKU <span className="text-rose-500">*</span>
                </label>
                <select
                  value={productCode}
                  onChange={(e) => setProductCode(e.target.value)}
                  disabled={loadingProducts || submitting}
                  required
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                >
                  {loadingProducts ? (
                    <option value="">Loading products…</option>
                  ) : (
                    products.map((p) => (
                      <option key={p.id} value={p.product_code}>
                        {p.product_code} — {p.product_name} ({p.net_quantity}, ₹{Number(p.mrp_inr)})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Artwork Code <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  type="text"
                  value={artworkCode}
                  onChange={(e) => setArtworkCode(e.target.value)}
                  disabled={submitting}
                  placeholder="e.g. A13"
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Title <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  disabled={submitting}
                  placeholder="e.g. Front & Back Launch Pack"
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Artwork Image (PNG / JPG, ≤10 MB) <span className="text-rose-500">*</span>
            </label>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => !submitting && fileInputRef.current?.click()}
              className={`cursor-pointer rounded-lg border-2 border-dashed p-4 text-center transition-colors ${
                dragActive
                  ? 'border-slate-900 bg-slate-100'
                  : file
                    ? 'border-emerald-300 bg-emerald-50/40'
                    : 'border-slate-300 bg-slate-50 hover:border-slate-400'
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
                <div className="space-y-2">
                  <img
                    src={previewUrl}
                    alt="Artwork preview"
                    className="mx-auto max-h-44 rounded-md border border-slate-200 bg-white object-contain"
                  />
                  <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span className="truncate max-w-xs">{file.name}</span>
                    <span className="text-slate-400">
                      ({(file.size / 1024 / 1024).toFixed(2)} MB)
                    </span>
                  </div>
                </div>
              ) : (
                <div className="py-4">
                  <ImagePlus className="mx-auto h-8 w-8 text-slate-400" />
                  <p className="mt-2 text-sm font-medium text-slate-700">
                    Drag &amp; drop artwork here, or click to browse
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">PNG or JPG up to 10 MB</p>
                </div>
              )}
            </div>
          </div>

          {submitting && (
            <div className="flex items-center gap-2.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs font-medium text-sky-800">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>Uploading artwork &amp; running OCR + AI compliance checks...</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !file}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              {isNewVersion
                ? `Upload v${existingArtwork.next_version_number}`
                : 'Upload & Check'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
