# MYSAFF — UI/UX Overhaul Notes

Prototype: `prototype/mysaff-ui-overhaul-prototype.html`. It is a single self-contained file (≈230 KB, no dependencies, works offline). Open it directly in any modern browser.

> This is exploration only. No file in `app/`, `components/`, `lib/` or `supabase/` was touched.

---

## 1. How to use the prototype

The dark bar at the top is prototype chrome, not part of the product.

| Control | What it does |
|---|---|
| **Ahli / Admin** | Switches between the member and admin experiences |
| **Peranan** | Ahli biasa · Admin (Bendahari) · Admin (Lajnah Tarbiah) · Super Admin. The UI changes to match the role: locked sections, read-only banners, disabled actions. |
| **Peranti** | 360 / 390 / 412 phone, 820 tablet, or full responsive. The app uses **container queries**, so each frame is a real responsive layout, not a scaled one. |
| **Keadaan** | Normal · Lambat (skeletons) · Luar talian (offline bar; network actions fail safely) · Ralat pelayan (error + retry) · Data kosong (empty states) |
| **Skrin Log Masuk** | Login screen. Typing `salah123` as the password shows the error state. |

All data is synthetic and pinned to **23 Sep 2026, 8:10 malam**, so the "live" Kuliah Maghrib session is scannable.

---

## 2. Design direction

- **Neutral first, green for meaning.** Surfaces are off-white and white. Brand green `#0F5132` (kept from `constants/theme.ts`) is used for primary actions, selected states and positive status. **Gold** appears only as brand accent: the live-activity CTA, rank and position chips, the PIPIS progress bar and the logo.
- **Restrained surfaces.** Radius is 8/12/16 (down from 16/20), there are only two shadow levels, and there is no glassmorphism or gradient decoration. Cards are used only where grouping helps. Most content is plain lists with dividers.
- **Type:** system font stack (no web-font download). Sizes are 12/13/15/17/20/24/30, and numbers use tabular figures.
- **Status is never colour-only.** Every pill carries an icon and a label, e.g. *Dibayar ✓ / Dalam proses ◷ / Tertunggak ⚠ / Gagal ✕*.
- **Dark theme** is included, built from the same tokens (Tetapan → Paparan).

## 3. Navigation architecture

### Member (mobile bottom bar)

`Utama · Aktiviti · [Imbas QR] · Bayaran · Direktori`

- The **centre Scan button stays**. This keeps the current app's deliberate decision that scanning is the one thing members *do* rather than *view*.
- **Kehadiran moves into Aktiviti** as a segment (*Program | Kehadiran*). Programs and attendance are the same domain; the current app spreads attendance across the Home strip and Scan.
- **Profil moves to the avatar** in the header, the familiar pattern, which frees a tab for Direktori. Notifications, Settings and the Panel Admin shortcut live there too.
- Tablet/desktop replaces the bottom bar with a sidebar.

### Admin

- **Mobile:** `Ringkasan · Ahli · Kehadiran · Kewangan · Lagi`.
- **Desktop:** a grouped sidebar: *Operasi* (Ahli, Kehadiran, Program), *Kewangan*, *Organisasi* (Department, Peranan), *Analitik*.
- This replaces the current long Hub Admin menu, which is grouped by department. Admins think in **tasks** ("who hasn't paid?"), not org-chart sections. Department still controls *permission*, just not *navigation*.
- Locked sections stay visible with a 🔒 and explain why. They are not hidden silently.

## 4. Member UX — what changed

| Area | Redesign |
|---|---|
| **Utama** | One **focus card** that picks the most time-sensitive thing: the live session with a *Imbas QR* CTA, otherwise the next activity. Below it, **Perlu tindakan** holds at most 3 items (money due, profile update, RSVP), then 4 quick actions, then compact attendance and payment summaries side by side, then 3 upcoming items and announcements. It is no longer a wall of cards. |
| **Aktiviti** | Type chips (Usrah/Program/Latihan/Acara/Pengumuman) and Akan datang/Lepas tabs, grouped by month. Each row shows date tile, title, day+time, location, type and attendance/RSVP status. |
| **Butiran aktiviti** | Date, time, location (with bersemuka/hibrid radius explained), organiser, **RSVP segmented control**, fee-due banner with a pay button, and the member's own attendance record. |
| **Kehadiran** | Overall ring, usrah vs program bars, a 12-month usrah strip (keeps the current `usrah-strip` concept), recent sessions, and a full history with search, status/type filters and a date range. |
| **Imbas QR** | 3-step flow: pick live activity → viewfinder → verifying. Outcomes: success (mode, time, distance), already attended, expired, invalid, offline. |
| **Bayaran** | Answers the two questions first: **"Perlu dibayar RM135.00"** with per-item *Bayar* and *Bayar semua*, then *Dibayar 2026 / Dalam proses*. Categories: Yuran Tahunan, PIPIS ASET progress to RM5,000, Program & Infaq campaigns. The ToyyibPay flow is simulated end-to-end: method → gateway → success/failure receipt. Pending payments get *Semak status* with a warning not to double-pay. |
| **Direktori** | Search with recent searches and suggestions, a filter sheet (Generasi / Kawasan / Jenis) with a live result count on the apply button, removable active-filter chips, highlighted matches, paged rendering ("Papar lagi"), and a privacy-aware member detail. |
| **Profil** | Identity header (ID, generation, position), 3 stats, and **collapsible groups** (Hubungan, Organisasi, Peribadi, Pendidikan & kerjaya) instead of one long form. Edit profile uses a short grouped form with inline validation. |
| **Notifikasi** | Category chips with unread counts, unread styling, tap-to-open (marks as read and deep-links), *Tanda semua dibaca* with **undo**, and empty states. |

## 5. Admin UX

- **Ringkasan:** 4 KPIs, each clickable to its filtered list. *Perlu perhatian* shows the live session, failed payments and accounts that have never logged in. Also a monthly attendance chart, the Yuran 2026 collection ring with status breakdown, and upcoming activities. Content follows the role's permissions.
- **Ahli:** a table on ≥720px (avatar, generation, area, attendance bar, fee status, account status, last login) and a list on mobile. Search, status chips with counts, generation filter, sort, pagination, add-member sheet with validation. Member detail has tabs (Ringkasan / Kehadiran / Bayaran / Akaun), reset temp password and suspend/reactivate, both behind confirmation.
- **Kehadiran:** live session card, then sessions table/list. Session detail has live counts (bersemuka vs online), **rotating QR display** (60s countdown, live counter), **manual/ad-hoc attendance** with member search, export, and *Tamatkan sesi*.
- **Kewangan:** Ringkasan / Rekod / Tertunggak / Kategori. Rekod is a filterable table with totals. Tertunggak offers bulk reminder and *Rekod tunai*. The record detail has a status change control (with confirmation) and an audit trail.
- **Program:** status chips (Aktif/Draf/Tamat) and a create/edit form covering type, organiser department, date/time, location, bersemuka/hibrid, **geofence radius slider**, optional fee, status and a notify toggle. Validation includes *end time after start*.
- **Department / Peranan:** department cards (head, admins, responsibilities). The role table opens a sheet with role and a per-department *Tiada / Lihat / Urus* setting, plus a visible **access matrix**.
- **Laporan:** monthly attendance (with a table view), attendance by generation, top members, and collection by category (Bendahari/Super only).

## 6. Responsive strategy

- **< 720px:** bottom navigation, lists, bottom sheets, FAB for the primary create action.
- **≥ 720px:** sidebar, sheets become centred dialogs, tables replace lists.
- **≥ 900px:** two-column dashboards (`2fr / 1fr`), and KPIs go to 4 across.
- Tables are **not** squeezed onto mobile. The same data renders as a list row with the 2–3 most important fields, with detail one tap away.
- Primary touch targets are ≥ 44px (compact chips and small buttons are 36px), and the page has no horizontal scroll at 360px. I checked this automatically across all 38 screens × 4 widths.

## 7. Performance strategy (for average phones)

- There are no animation libraries. Motion is limited to 150–250ms CSS transitions (sheet slide, page fade), and all of it is disabled under `prefers-reduced-motion`. The only looping animations are the skeleton shimmer and the scan laser, which show only while they have meaning.
- **One SVG sprite** holds about 60 icons referenced by `<use>`. The prototype has no images at all: avatars are initials.
- Charts are CSS bars, `conic-gradient` rings and progress bars. There is no chart library on the hot path.
- **Search/filter re-renders only the list region**, not the screen. Long lists are paged at 20–30 rows.
- **Implementation mapping:** use `FlatList`/`FlashList` with fixed row heights, `expo-image` for avatars with small thumbnails, and swap `react-native-gifted-charts` for simple `View`-based bars where possible. Reanimated should drive only the sheet, and the rest can be plain RN.

## 8. Component system (proposed `components/ui`)

**Tokens** (extend `constants/theme.ts` + `tailwind.config.js`):
- colours: `g-900…g-50`, `gold-*`, `ink-1…4`, `line`, and `ok/warn/due/bad/info/neutral` each with a `-bg` pair
- spacing on a 4pt scale
- radius 8/12/16/pill
- two elevations
- durations of 180ms

**Components:**
- `Button` (pri / sec / soft / ghost / danger / gold, sm, loading, disabled)
- `IconButton` with badge
- `ListItem` (leading icon/avatar/date-tile, title, description, trailing)
- `KV` row
- `StatusPill` (payment, member and attendance variants)
- `TypeTag`
- `Avatar`
- `Chip` / `FilterChip` (removable)
- `Segmented`
- `UnderlineTabs`
- `SearchField`
- `TextField` with inline error
- `Switch`
- `ProgressBar`, `Ring`, `BarChart`, `MonthStrip`
- `KpiTile`
- `FocusCard`
- `TodoRow`
- `EmptyState`, `ErrorState`, `OfflineBar`
- `Skeleton`
- `BottomSheet` (dialog on wide screens)
- `ConfirmDialog`
- `Toast` with action
- `ReadOnlyNotice` / `NoAccess`

Many of these already exist in `components/ui` (`badge`, `segmented`, `empty-state`, `confirm-dialog`, `tab-bar`, `stat-card`…). The migration is mostly **restyling and adding variants**, not new architecture.

## 9. Migration considerations

1. **Tokens first.** Update `constants/theme.ts` and `tailwind.config.js` (radius, new status colours, gold). Many screens improve with no code change.
2. **Navigation second.** In `app/(app)/_layout.tsx`, `Tabs` becomes Utama · Aktiviti · Scan · Bayaran · Direktori. `profil` becomes `href: null`, reached from the header avatar. New inner screens still need `href: null` (the known Expo Router tab bug).
3. **Screen by screen:** Utama → Bayaran → Aktiviti/Kehadiran → Direktori → Profil. Each one reuses existing `lib/*` queries unchanged.
4. **Admin:** introduce the task-based admin shell (`admin/_layout.tsx`) and keep existing admin screens as routes behind it. Rebuild Ringkasan and the list screens first. Keep `lib/permissions.tsx` (`canView` / `canEdit`) as the only source of UI gating, with RLS as the real authority.
5. **Web (Vercel):** the sidebar layout only triggers on wide web viewports, so mobile builds are unaffected.
6. No schema, RLS, auth or Edge Function changes are needed for the visual overhaul. The only possible data additions are an RSVP table (if `lib/rsvp.ts` doesn't already cover it) and notification read state. **Verify before building.**

## 10. Features that must remain

- Email/password login, biometric login, forgot password, forced temp-password change, 20-minute idle logout, suspension gate
- QR scan with **geofence**: bersemuka rejects out-of-radius, hibrid labels out-of-radius as Online. Gallery QR upload stays.
- The 12-month usrah record, usrah history, naqib/mad'u (Perkaderan) panels
- Yuran Tahunan, PIPIS ASET, ad-hoc payments via **ToyyibPay** (shared callback), payment date **and time** on records
- Directory privacy (`list_members_directory` fields only), MBM couples, birthdays, org chart, rankings
- Album (Google Drive) and delete-album flow, comments, announcements
- Admin: departments, generations, admins/super admins, provisioning, bulk reset, activity log, Excel import/export templates, live event attendance
- Department-based `admin_assignments` permissions (`can_view` / `can_edit`)

## 11. Final UX check

| Question | Answer in prototype |
|---|---|
| Understand Home in 5s? | Yes. There is one focus card, ≤3 to-dos, and money and attendance each summarised in one number. |
| Find attendance quickly? | Home quick action, Home summary card, or Aktiviti → Kehadiran: 1 tap. |
| Payment status immediately? | Bayaran opens on "Perlu dibayar RMx" with per-item pay. Paid/pending sit directly below. |
| QR attendance quickly? | Centre tab from anywhere, plus the gold CTA on Home when a session is live. |
| Find a member quickly? | Search icon on Home, then instant search with suggestions and filters. |
| Admin status quickly? | 4 clickable KPIs plus a *Perlu perhatian* list. |
| Works at 360px? | Checked automatically across every screen: no horizontal overflow, and no touch target under 36px. |
| Lightweight? | One file, no dependencies, no images, CSS-only charts. |
