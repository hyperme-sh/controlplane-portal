/** Shared product guidance; each enrollment path keeps its own authorization. */
export function HostEnrollmentGuide() {
  return (
    <section className="hm-panel" aria-labelledby="hm-enrollment-modes">
      <h2 id="hm-enrollment-modes">Choose how to enroll</h2>
      <p className="hm-muted mt-2 text-sm">
        <strong>Default for owners: installer and portal approval.</strong>{" "}
        Start the installer on your box, sign in using its device-code flow,
        then open the host approval link it provides. Review the box and approve
        the installation in the portal. For an SSH-only box, open the displayed
        sign-in URL and enter the code on another device, then follow the host
        approval link. Keep the installer running to complete enrollment.
      </p>
      <p className="hm-muted mt-2 text-sm">
        <strong>Rare alternative: token setup for non-owner or batch installs.</strong>{" "}
        Use Register a box to issue a one-time enroll token, then configure
        HYPERMESH_TENANT_ID and HYPERMESH_ENROLL_TOKEN in agent.env on the box.
        Experimental Apple silicon enrollment remains paused and uncertified;
        certification and selling are unavailable for that class.
        Host membership alone does not enroll a device. Neither enrollment path
        certifies hardware or makes the host available for paid workloads.
      </p>
    </section>
  );
}
