repo: T-R3x3r/Hearthscale
branch: main
path: apps/web/src

## Last sync

date: 2026-08-12T20:51:01Z

### Updated in this project

- New landing homepage: hero avatar set inside the headline, cursor-tracking eyes
- In-page app.hearthscale.com mockup rebuilt from the real Sidebar / PageHeader / ChatPage / Composer code
- Static darker nav bar, design-system button radii, boxed pricing plans
- Composer in the mockup rebuilt from packages/ui/src/Composer.tsx (current two-row design) with the real PlusIcon / ToolsIcon / GuardIcon geometry from packages/ui/src/icons.tsx
- Copy kept verbatim from the current marketing page, with "Hearth" reserved for the avatar

## Screen map

| Screen | Repo files |
| --- | --- |
| Hearthscale Landing.dc.html (page copy) | apps/web/src/App.tsx, apps/web/src/components/SiteHeader.tsx, apps/web/src/components/SiteFooter.tsx |
| Hearthscale Landing.dc.html (app mockup) | apps/web/src/app/Sidebar.tsx, apps/web/src/app/PageHeader.tsx, apps/web/src/app/chat/ChatPage.tsx, apps/web/src/app/chat/ChatTranscript.tsx, apps/web/src/app/app.css, packages/ui/src/Composer.tsx, packages/ui/src/icons.tsx |
| Hearth avatar rig | design system templates/avatar/hearth-face.js |
