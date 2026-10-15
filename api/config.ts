// Valores públicos que a página precisa para abrir o login e o banco (nenhum segredo).
export function GET(): Response {
  return Response.json(
    {
      supabaseUrl: process.env.SUPABASE_URL || "",
      supabaseAnonKey: process.env.SUPABASE_ANON_KEY || "",
      donos: (process.env.MARKOO_OWNER_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
