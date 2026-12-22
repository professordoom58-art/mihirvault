# Dependencies
/node_modules
/.pnp
.pnp.*
.yarn/*
!.yarn/patches
!.yarn/plugins
!.yarn/releases
!.yarn/versions

# Next.js build & cache
/.next/
/out/
/build
next-env.d.ts

# Local Vault storage (uploaded workbooks & local manifest)
/.local-vault/

# Environment variables & secrets
.env
.env.local
.env.development.local
.env.test.local
.env.production.local
!.env.example

# Vercel
.vercel

# TypeScript
*.tsbuildinfo

# Testing & coverage
/coverage

# Debug logs
npm-debug.log*
yarn-debug.log*
yarn-error.log*
pnpm-debug.log*
.pnpm-debug.log*

# OS & Editor files
.DS_Store
Thumbs.db
*.pem
.vscode/*
!.vscode/extensions.json
.idea
*.swp
*.swo