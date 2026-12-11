// Home page of the support agent, route /support (SCRUM-150). Owner: Neslihan.
// Only a placeholder for now, so the header link and the login redirect have a real page.
// AdminComingSoon is not used because it reads the /admin menu, which has no support items.
export default function SupportHome() {
  return (
    <section className="container section empty-state">
      <h3>Chat queue</h3>
      <p className="muted">
        The live chat with customers comes in Sprint 4 (SCRUM-123 to 126, 133).
      </p>
    </section>
  );
}
