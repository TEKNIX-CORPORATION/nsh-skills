# Light and dark

- An app follows the system unless `"appearance"` in `nsh.json` says otherwise. One that follows the system and has a settings screen gets the kit's `ThemePicker` there, and calls `keepAppearance()` once when it starts so that the choice holds. One that has settled on `light` or `dark` offers no choice.
- Each colour of the theme has a value for light and one for dark (`one_sided_color`). Without the second, both use the same.
- Text needs 4.5 to 1 against what it lies on, large text and signs 3 to 1. The audit finds pairs of the theme below 3 to 1 (`unreadable_pair`); between 3 and 4.5 it is yours to see.
- Look at both in a screenshot. Pictures, shadows, charts and hairlines are what goes wrong there, and nothing here checks them.
