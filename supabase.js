
/* StarVile — Supabase connection */

const SUPABASE_URL = "https://nagucxxdbjopmnmubcui.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_RmGljO9gv4MWhfXSxlfEug_Fj_Ncky4";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);
console.log("Supabase client:", supabaseClient ? "Loaded" : "Missing");