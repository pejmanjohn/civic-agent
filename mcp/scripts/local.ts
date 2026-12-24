export const localId = "00000000-0000-4000-8000-000000000001";
export const state = process.env.FIXTURE_TEST
  ? ".local/test-state"
  : (process.env.MCP_LOCAL_STATE ?? ".cloudflare/state");
export const sqlId = "00000000-0000-4000-8000-000000000002";
