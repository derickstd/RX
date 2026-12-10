import { useLocation } from 'react-router-dom'

// DRAFT templates. Have a Ugandan lawyer review them before launch, especially the credits section.
const privacy = [
  ['What we collect', 'Your name, email, phone number, wallet address, the properties, tenants, payments and messages you enter, your approximate location when you allow it, and app activity. In-app calls use call setup signaling; Rx does not record call audio.'],
  ['Why we use it', 'To run your account, show listings and services, record rent and credits, send reminders you or your landlord request, and keep the platform safe.'],
  ['Who sees it', 'Other users see only what you choose to publish, such as listings and service profiles. Landlords see their own tenants. Call signaling is available only to call participants; call audio connects directly between participants and is not recorded by Rx. Call setup uses a public STUN service, which may process network IP addresses. Our database host, Supabase, stores account and call signaling data on our behalf. We do not sell your data.'],
  ['Your rights', 'Under the Data Protection and Privacy Act, 2019 you may ask to see, correct, export or delete your data. Use Account → Download my data, or Delete my account. For anything else, contact us at the address below.'],
  ['Keeping it safe', 'Access is controlled per account and per role. No system is perfectly secure, so please use a strong password.'],
  ['Contact', 'support@your-domain.example (replace with your real address).'],
]
const terms = [
  ['Using Rx', 'You must give accurate information and keep your login private. Accounts that break these terms or are repeatedly reported may be flagged or suspended. You can appeal from your Account page.'],
  ['Listings and services', 'You are responsible for what you post. Rx reviews listings before they appear but does not guarantee them. Meet and verify before you pay anyone.'],
  ['Credits', 'Credits are bought, sent to other users and cashed out at the prices and fees shown in the app, which Rx may change with notice. Credits are not a bank deposit and earn no interest. [Have a lawyer confirm how credits are regulated before launch.]'],
  ['In-app calls', 'Voice calls require an Rx account, microphone permission and a working internet connection. Rx does not record calls.'],
  ['Rent records', 'Rent records are kept by landlords. Rx provides the tools but is not a party to any tenancy agreement.'],
  ['Changes', 'We may update these terms. Continued use means you accept the update.'],
]
export default function Legal() {
  const isPrivacy = useLocation().pathname === '/privacy'
  return (
    <div className="px-5 pb-10 pt-[max(2rem,env(safe-area-inset-top))]">
      <h1 className="font-display text-3xl font-extrabold text-lake">{isPrivacy ? 'Privacy policy' : 'Terms of use'}</h1>
      <p className="mt-1 rounded-lg bg-sun/40 p-2 text-sm">Draft for review. Last updated December 2026.</p>
      {(isPrivacy ? privacy : terms).map(([h, t]) => <section key={h} className="mt-5"><h2 className="font-semibold">{h}</h2><p className="mt-1 text-ink/80">{t}</p></section>)}
    </div>
  )
}
