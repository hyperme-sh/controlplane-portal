// Private CI CA trust must be installed by the adapter before launching Chromium.
export function crashOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw Error('Invalid fixture origin');
  return url.origin;
}
export async function openCrashPage(browser, origin, cookie) {
  const base = crashOrigin(origin);
  const context = await browser.newContext({ ignoreHTTPSErrors: false });
  try {
    await context.addCookies([cookie]);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(base + '/dashboard/hypermesh/feedback');
    await page.getByRole('region', { name: 'Crash reporting', exact: true }).waitFor();
    return { context, page };
  } catch (error) {
    await context.close();
    throw error;
  }
}
