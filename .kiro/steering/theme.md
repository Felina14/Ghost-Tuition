# Theme

**Precedence:** this file overrides any global or user-level UI/style steering and any style skill (for example industrial-brutalist-ui, minimalist-ui, design-taste-frontend) for this project. If guidance conflicts, the Bones visual language below wins.

## Visual language

- Dark background (near-black with a slight blue or violet tint).
- Bone-white skeletons with a soft glow.
- The learner's skeleton uses one accent colour, used consistently across all apps.
- Bones, the character, is drawn in bone-white.
- Success = the bones glow. Mistakes highlight the specific body part with an outline and a label (see accessibility.md).
- Friendly-spooky, never scary. Users include children. No gore, no jump scares, rounded and playful shapes, a warm voice and tone.
- Each app may adjust accents and decoration in its own theme file, but keeps the dark background, bone-white skeletons and single learner accent colour.

## Implementation notes

- Define colours, glow and spacing as shared design tokens (CSS variables) in `/skeleton`; app themes override only the allowed accents.
- 2D canvas rendering. Keep glow cheap (layered strokes or shadowBlur at a small radius) to hold 20+ fps.
