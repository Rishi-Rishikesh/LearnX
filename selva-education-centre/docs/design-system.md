# Selva Education Centre — UI/UX Design System (Phase 3)

## 1. Visual Direction: Monochrome Academic Editorial
- **Foundation:** Pure White (`#FFFFFF`) and Deep Ink Black (`#0A0A0A` / `#09090B`) with crisp `1px` structural borders, generous card padding (`16dp`), and zero generic multi-color ed-tech gradients.
- **Display Modes:** `Light Mode`, `Dark Mode`, and `Follow Device Settings` (`ThemeContext.tsx`).
- **Accessibility:** Minimum `48×48 dp` touch targets (`touchTarget`), WCAG AA+ contrast in both Light and Dark modes, bilingual Tamil/English line-heights (`lineHeight >= 1.4x`), and screen-reader roles.

## 2. Motion & Animated Background System (`MotionContext.tsx`)
- **Animated Background:** `ON` / `OFF` toggle rendering subtle low-contrast geometric SVG lines & circles (`AnimatedBackground.tsx`).
- **Animation Intensity:** `Low` (`0.65×`), `Medium` (`1.0×`), `High` (`1.4×`).
- **Reduce Motion:** App toggle + OS `AccessibilityInfo.isReduceMotionEnabled()` override; disables all background motion and transitions cleanly without affecting readability or performance.

## 3. Bilingual Support (`en.json` & `ta.json`)
- Instant runtime switching between **English** and **Tamil (தமிழ்)** via `SettingsScreen` and `LoginScreen`.
- `pickLocalized(lang, enText, taText)` ensures clean display with graceful fallback across lessons, topics, exams, assignments, notifications, calendar, fees, and FAQs.
