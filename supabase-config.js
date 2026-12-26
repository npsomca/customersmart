// supabase-config.js
const SUPABASE_URL = 'https://fhgtqbgmxwbtmrhqtccc.supabase.co';
const SUPABASE_ANON_KEY = ''sb_publishable_8s1KVw9S7bKhOcNrGp-6xg__gPzUR-I';

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const VAULT_BUCKET = 'customer-vault';
