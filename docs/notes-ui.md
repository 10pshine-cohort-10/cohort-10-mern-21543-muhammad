# Notes dashboard and rich-text editor

## Setup and dependencies

This feature builds on PR #4 (notes API, including its no-store fix) and PR #5 (React authentication and Jest). Both were unmerged when this branch was created. PR #6 targets main as a draft; review the feature commit separately until its prerequisites merge. No database schema change is introduced. Use the existing MySQL setup and npm run dev instructions.

## Behavior

After login, the dashboard lists the current user's note summaries, twelve per page, with their name/email and logout. Open a title to fetch and edit that note. New note opens a blank editor. Save returns to page one and refreshes; Cancel returns to the list. Dirty cancellation asks for confirmation; browser reload/close warns when edits are unsaved. Deletion requires explicit confirmation; successful deletion refreshes or returns to the preceding page if needed.

Tiptap supports bold, italic, headings, lists, undo/redo, and the StarterKit text structure. Title validation matches the API's 1–200 Unicode characters; sanitized HTML is limited to 50,000 UTF-8 bytes. Failed saves retain the draft for retry. Requests in flight disable duplicate mutations and abort on unmount. A network failure may still leave a committed write on the server; this API does not offer idempotency keys. PUT uses the existing last-write-wins semantics.

Session expiry during list/read/delete returns to login. Expiry during saving retains the editor and tells the user to copy unsaved text before choosing Return to login. Drafts are kept only in component memory, never localStorage. Actual navigation or closing the tab loses them. Authentication and ownership remain enforced by the backend.

## Rich-text safety

DOMPurify sanitizes server content before Tiptap initialization, pasted HTML before parsing, and outgoing HTML before saving. Allowed tags are paragraphs, line breaks, bold/italic/strike, h2/h3, lists, blockquotes, code/pre, and horizontal rules. Attributes, links, images, embeds, scripts, styles, data attributes, and ARIA attributes from content are excluded. Note titles and account details render as React text. Existing unsupported markup is removed when edited/saved. The backend still stores untrusted text; every other HTML-rendering client must sanitize independently.

## Validation

Jest tests cover the dashboard, pagination, read/edit, create/save, failed saves, cancellation, deletion confirmation/failure, expired sessions, HTML sanitization, Unicode sizes, API request methods, and malformed responses. Existing authentication tests isolate Dashboard as a child component; dashboard/editor tests exercise actual Tiptap rendering. Run npm test and npm run typecheck. GitHub CI also runs MySQL integration tests. Visual checks use disposable preview data and do not replace live database tests.
