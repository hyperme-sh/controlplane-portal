export function HostEnrollmentGuide() {
  return (
    <section className="hm-panel" aria-labelledby="hm-enroll-installer">
      <h2 id="hm-enroll-installer">Install Hypermesh on your host</h2>
      <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
        <li>Start the installer on the computer you want to enroll. Leave it running.</li>
        <li>Open the sign-in link and enter the code shown by the installer. You can use a browser on another device.</li>
        <li>Open the approval link from the installer. Check the host name, then approve the installation.</li>
      </ol>
    </section>
  );
}
