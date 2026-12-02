/**
 * Let the admin save content types that have their own `status` field.
 *
 * Strapi 5's content manager reads `status` in the request body as the
 * draft/published choice and rejects anything else ("Validation error:
 * Invalid status"). Bookings, orders, session credits, subscribers, logs …
 * have a `status` field of their own (pending, paid, …) and no draft/publish,
 * so every admin save of them failed.
 *
 * For content types without draft/publish the draft/published choice is
 * always "published", so we drop the body's `status` before that check only.
 * The record's own status is still saved: the controller takes the data from
 * the body separately.
 */
const DRAFT_STATUSES = new Set(['draft', 'published']);

export function patchContentManagerStatusField(strapi: any) {
  let dimensions: any;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const pkg = require.resolve('@strapi/content-manager/package.json');
    dimensions = require(pkg.replace(/package\.json$/, 'dist/server/controllers/validation/dimensions.js'));
  } catch {
    strapi.log.warn('[status-field-fix] content-manager internals not found; admin saves of types with a status field may fail');
    return;
  }
  const original = dimensions?.getDocumentLocaleAndStatus;
  if (typeof original !== 'function' || original.__statusFieldFix) return;

  const patched = async (request: any, model: string, opts?: any) => {
    const ct = strapi.getModel(model);
    const hasOwnStatus = !!ct?.attributes?.status && !ct?.options?.draftAndPublish;
    if (hasOwnStatus && request && request.status !== undefined && !DRAFT_STATUSES.has(request.status)) {
      const { status: _ownStatus, ...rest } = request;
      return original(rest, model, opts);
    }
    return original(request, model, opts);
  };
  (patched as any).__statusFieldFix = true;
  dimensions.getDocumentLocaleAndStatus = patched;
}

/**
 * The content manager also overwrites `status` in what it sends to the admin
 * (the edit form gets undefined, the list gets "published"), so the edit
 * view would show an empty status and a save could clear it. Keep the
 * record's own value for content types that have their own status field.
 * Call from bootstrap (services exist by then).
 */
export function patchContentManagerStatusOutput(strapi: any) {
  const meta = strapi.plugin('content-manager')?.service('document-metadata');
  if (!meta || meta.__statusFieldFix) return;
  const ownStatus = (uid: string) => {
    const ct = strapi.getModel(uid);
    return !!ct?.attributes?.status && !ct?.options?.draftAndPublish;
  };

  const format = meta.formatDocumentWithMetadata.bind(meta);
  meta.formatDocumentWithMetadata = async (uid: string, document: any, opts?: any) => {
    const result = await format(uid, document, opts);
    if (document && result?.data && ownStatus(uid)) result.data.status = document.status;
    return result;
  };

  // List view: getStatus(version) is used to label each row. Rows of types
  // with their own status carry it already (draft/publish rows never do).
  const getStatus = meta.getStatus.bind(meta);
  meta.getStatus = (version: any, others?: any) =>
    typeof version?.status === 'string' && !DRAFT_STATUSES.has(version.status) && version.status !== 'modified'
      ? version.status
      : getStatus(version, others);

  meta.__statusFieldFix = true;
}
