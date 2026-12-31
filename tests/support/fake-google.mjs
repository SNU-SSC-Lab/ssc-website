// Loaded into the server of the site by portal.mjs: what the site asks Google goes to the test instead.
const real = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const { hostname, pathname } = new URL(input);
  return real(hostname.endsWith(".googleapis.com") ? new URL(pathname, process.env.SSC_TEST_GOOGLE) : input, init);
};
