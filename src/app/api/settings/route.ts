// Preferences are local only, including for clients predating the migration.
export function GET() { return Response.json({ settings: null }); }
