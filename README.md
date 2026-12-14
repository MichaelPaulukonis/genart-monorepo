# GenArt Monorepo

A monorepo for creative coding and generative art projects using Nx.

## Projects

- **[duo-chrome](./apps/duo-chrome/)** (port 5173) - Duotone image compositions using color pallettes
- **[monochromifier](./apps/monochromifier/)** (port 5178) - Create square black-and-white imates from non-square color images (for use with duo-chrome)
- **[crude-collage-painter](./apps/crude-collage-painter/)** (port 5174) - Interactive collage painting tool
- **[those-shape-things](./apps/those-shape-things/)** (port 5175) - Geometric tile-based compositions with color palettes
- **[computational-collage](./apps/computational-collage/)** (port 5176) - Advanced collage creation with multiple composition modes
- **[dragline](./apps/dragline/)** (port 5177) -  A draggable text landscape
- **[aggressive-text-waves](./apps/aggressive-text-waves/)** (port 5179) - Text animated on a character grid, driven by 2D Perlin noise
- **[dottr](./apps/dottr/)** (port 5180) - Turns an image into a colour dot mosaic (circles and/or squares, one colour per grid cell)
- **[color-separator](./apps/color-separator/)** (port 5181) - Splits an image into print-style colour separations, with dither, halftone and Riso-ink composites

<img src="./apps/aggressive-text-waves/docs/screenshots/aggressive-text-waves-main.png" alt="Screenshot of aggressive-text-waves showing words drifting across a noise field" style="width:auto; height:150px;">\
Aggressive Text Waves - words drift across a character grid toward a wandering gravity well

<img src="./apps/duo-chrome/docs/reference/screenshots/duo-chrome-info-box.png" alt="image from duo-chrome" style="width:auto; height:150px;">\
Duo-chrome composition with info-box

<img src="./apps/monochromifier/docs/screenshots/monochromifier-main-00.png" alt="screenshot of main monochromifier UI" style="width:150px; height:auto;">\
Monochromifier main UI

<img src="./apps/dragline/docs/screenshots/dragline-main.png" alt="screenshot of dragline showing text blocks and help screen" style="width:auto; height:150px;">\
Dragline, with text blocks and help screen

<img src="./apps/computational-collage/docs/screenshots/computational-collage-main.png" alt="Screenshot of collage app showing a generated collage" style="width:auto; height:150px;">\
Computational Collage app showing a generated collage and UI

<img src="./apps/crude-collage-painter/docs/screenshots/crude-collage-painter-main.png" alt="Screenshot of collage painter app with UI" style="width:auto; height:150px;">\
Crude Collage Painter app with collage and UI

<img src="./apps/color-separator/docs/screenshots/readme/soursweets_halftone_fp.jpg" alt="Screenshot of color-separator showing a halftoned separation in Riso Fluorescent Red" style="width:auto; height:150px;">\
Color Separator - one plate halftoned in Riso Fluorescent Red

<img src="./apps/dottr/docs/screenshots/readme/circles_00.jpg" alt="Screenshot of dottr showing an image rendered as a grid of coloured circles" style="width:auto; height:150px;">\
Dottr - an image as a colour dot mosaic, one sampled circle per grid cell

## Shared Libraries

- **[@genart/p5-utils](./libs/p5-utils/)** - Common p5.js utilities and helper functions
- **[@genart/color-palettes](./libs/color-palettes/)** - Colors and palette management
- **[@genart/version-utils](./libs/version-utils/)** - Shared version display utilities (future consolidation)

## Quick Start

```bash
# Install dependencies
pnpm install

# Run all projects in development mode
pnpm dev

# Build all projects
pnpm build
```

## Development

Each project runs on its own port and can be developed independently:

```bash
# Run specific project
nx dev duo-chrome              # http://localhost:5173
nx dev crude-collage-painter   # http://localhost:5174
nx dev those-shape-things      # http://localhost:5175
nx dev computational-collage   # http://localhost:5176
nx dev dragline                # http://localhost:5177
nx dev monochromifier          # http://localhost:5178
nx dev aggressive-text-waves   # http://localhost:5179
nx dev dottr                   # http://localhost:5180
nx dev color-separator         # http://localhost:5181


# Build specific project
nx build duo-chrome
nx build crude-collage-painter

# Run all projects simultaneously
pnpm dev
```

## Project Structure

```
genart-monorepo/
├── apps/                      # Individual applications
│   ├── duo-chrome/            # Duotone compositions
|   ├── [...]                  # [etc.]
│   ├── crude-collage-painter/ # Collage painting tool
│   ├── those-shape-things/    # Geometric tile compositions
│   └── computational-collage/ # Advanced collage creation
├── libs/                     # Shared libraries
│   ├── p5-utils/            # Common utilities
│   └── color-palettes/      # Color management
├── tools/                   # Build and deployment tools
├── docs/                    # Documentation
│   ├── guides/             # How-to guides
│   └── architecture/       # Technical documentation
└── dist/                   # Build outputs
```

## Adding New Projects

See [docs/guides/adding-projects.md](./docs/guides/adding-projects.md) for detailed instructions on adding new creative coding projects to the monorepo.

## Architecture

See [docs/architecture/overview.md](./docs/architecture/overview.md) for technical details about the monorepo structure and design decisions.

## Version Management and Deployment

This monorepo uses **Nx Release with independent versioning** - each app maintains its own version number and can be released independently.

### Quick Release and Deploy

```bash
# Release and deploy a specific app (one command)
nx run duo-chrome:release-deploy
nx run crude-collage-painter:release-deploy
nx run <app-name-here>:release-deploy

# Release all changed apps
nx release
```

### Changelog System

The monorepo uses a **hybrid changelog approach**:

- **App changelogs** (`apps/*/CHANGELOG.md`) - automatically generated for app-specific changes
- **Workspace changelog** (`/CHANGELOG.md`) - manually aggregated for infrastructure changes

```bash
# Validate commit messages follow conventions
node scripts/validate-changelog.js --staged

# Update workspace changelog (after app releases)
npm run gen:changelog:apply
```

### Conventional Commits

Use conventional commit messages for automatic version bumping:

```bash
# Feature (minor bump: 0.1.0 → 0.2.0)
git commit -m "feat(duo-chrome): add new color blending mode"

# Bug fix (patch bump: 0.1.0 → 0.1.1)  
git commit -m "fix(dragline): resolve canvas scaling issue"
```

See [docs/guides/version-management.md](./docs/guides/version-management.md) for complete documentation.

## Commands

```bash
# Development
pnpm dev                    # Run all projects
nx dev <project-name>       # Run specific project

# Building
pnpm build                  # Build all projects
nx build <project-name>     # Build specific project

# Version Management
nx release                  # Release all changed apps
nx release --projects=<app> # Release specific app
nx run <app>:release-deploy # Release and deploy app

# Deployment
nx run <app>:deploy         # Deploy specific app
nx run-many --target=deploy # Deploy all apps

# Code Quality
pnpm lint                   # Lint all projects
nx lint <project-name>      # Lint specific project

# Utilities
nx graph                    # View project dependency graph
nx affected:build           # Build only affected projects
```

## Version Display

All applications include version display functionality that shows the current version from each app's `package.json`:

- **duo-chrome**: Press `H` or `I` to open help overlay with version info
- **crude-collage-painter**: Press `?` or `h` to open help screen with version info  
- **those-shape-things**: Press `I` to open about dialog with version info
- **computational-collage**: Press `Q` to open about dialog with version info

Version information is automatically generated during the build process and always reflects the current package.json version.

### Troubleshooting Version Display

If version display shows "v1.0.0" instead of the expected version:

1. **Check build process**: Ensure the app was built with `nx build <app-name>`
2. **Verify package.json**: Confirm the app's package.json has a valid version field
3. **Clean build**: Try `rm -rf dist/apps/<app-name>` and rebuild
4. **Check console**: Look for version loading warnings in browser developer tools

The version generation happens automatically during build - no manual configuration needed.

## Contributing

1. Follow the [project addition guide](./docs/guides/adding-projects.md) for new projects
2. Use StandardJS code style (enforced by ESLint)
3. Extract common patterns into shared libraries when appropriate
4. Update documentation when adding new features or projects
