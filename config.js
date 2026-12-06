// Fill these in to sync the plan between group members (see README.md, section "ฐานข้อมูล").
// Leave empty to keep the plan on this device only.
// Supabase → Connect (or Project Settings → API Keys): copy the Project URL and the Publishable key
// (sb_publishable_…; an older anon key eyJ… also works). Never put the secret / service_role key here.
// The publishable key is safe in a browser: the database only exposes get_trip / save_trip.
window.TRIP_CONFIG = {
  supabaseUrl: 'https://veuvtqvhaanmsgzfurqr.supabase.co',
  // Everyone who opens the site joins this one trip (a ?trip=… link still overrides it).
  tripId: '65391d09-507b-453d-b94d-ba5ad448509f',
  supabaseAnonKey: 'sb_publishable_MaVPxz4Cvd_vPqQ4u8wgQQ_73Z0Dzk7'
};
