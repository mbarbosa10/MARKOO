// Tokens do MARKOO: os valores vivem em src/index.css (variáveis CSS, com modo escuro). Aqui só mapeamos nomes para elas.
// Preflight desligado de propósito: o CSS antigo da página continua valendo e nada muda de aparência.
/** @type {import('tailwindcss').Config} */
export default {
  content: ["./public/*.html", "./public/*.js", "!./public/markoo-runtime.js"],
  corePlugins: { preflight: false },
  darkMode: ["selector", '[data-tema="escuro"]'], // as cores já trocam sozinhas pelas variáveis; dark: só para exceções
  theme: {
    spacing: { 0: "0px", 1: "var(--sp-1)", 2: "var(--sp-2)", 3: "var(--sp-3)", 4: "var(--sp-4)", 6: "var(--sp-6)", 8: "var(--sp-8)", 12: "var(--sp-12)", 16: "var(--sp-16)", px: "1px" },
    colors: {
      transparent: "transparent", current: "currentColor",
      primary: { DEFAULT: "var(--accent)", ink: "var(--accent-ink)", soft: "var(--accent-soft)" },
      secondary: { DEFAULT: "var(--secondary)", ink: "var(--secondary-ink)" },
      background: "var(--bg)", surface: { DEFAULT: "var(--panel)", soft: "var(--soft)", hover: "var(--hover)" },
      border: "var(--line)", text: { DEFAULT: "var(--ink)", muted: "var(--muted)" },
      success: { DEFAULT: "var(--ok)", soft: "var(--ok-soft)" }, warning: { DEFAULT: "var(--warn)", soft: "var(--warn-soft)" },
      brand: { DEFAULT: "var(--brand)", soft: "var(--brand-soft)", ink: "var(--brand-ink)" }, error: { DEFAULT: "var(--bad)", soft: "var(--bad-soft)" }, info: { DEFAULT: "var(--info)", soft: "var(--info-soft)" },
    },
    fontFamily: { sans: ["var(--f-body)"], mono: ["var(--f-mono)"] },
    fontSize: { xs: ["var(--fs-12)", "1.5"], sm: ["var(--fs-14)", "1.5"], base: ["var(--fs-16)", "1.5"], xl: ["var(--fs-20)", "1.2"], "2xl": ["var(--fs-24)", "1.2"], "3xl": ["var(--fs-32)", "1.2"], "4xl": ["var(--fs-40)", "1.2"] },
    fontWeight: { normal: "400", medium: "500", semibold: "600" },
    borderRadius: { none: "0", md: "var(--r-md)", lg: "var(--r-lg)", full: "var(--r-full)" },
    boxShadow: { sm: "var(--sh-sm)", md: "var(--sh-md)", lg: "var(--sh-lg)", none: "none" },
    maxWidth: { content: "var(--max-w)", full: "100%" },
    minWidth: { menu: "220px", 0: "0px" },
    zIndex: { menu: "80" },
    extend: { padding: { page: "var(--page-x)", card: "var(--card-p)" }, gap: { grupo: "var(--gap-grupo)", secao: "var(--gap-secao)" } },
  },
};
