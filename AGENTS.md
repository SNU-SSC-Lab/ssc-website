<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Design system

Before any UI change, read `docs/design/DESIGN_SYSTEM.md`. It overrides your own taste and any outside reference (21st.dev, other sites): take structure and behaviour from those, never their colours, fonts, radii, shadows or motion.

- Every page stands on the steel plate: `Page` and `PageHead` (`components/steel.tsx`), or `MemberPage` (`components/member-page.tsx`). Text goes on `.st-sheet`. The landing's first screen is **Stage**; do not bring its styles into other pages.
- Use the tokens in `app/design-system.css`, the parts in `app/steel.css` and the components listed in §7. Add no new rules to `app/globals.css`.
- After the change run `npm run check:design`. Fix what it reports. Do not run `--accept-new` or add `design-ok` to get past it unless the user agrees.
