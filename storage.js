// Cloud storage is accessed through the authenticated Supabase REST/RPC client.
// The old SQLite database is preserved on disk and is never exposed by active routes.
export {createSupabase} from './lib/supabase.js';
