import { Page } from '../components/ui.jsx';

const SECTIONS = [
  ['Who runs this', 'SUSL Lost & Found is an independent personal project. It is not an official service of Sabaragamuwa University of Sri Lanka, and the university does not run or endorse it.'],
  ['What is collected', 'Your email address and name, and if you add them your student or staff number, phone number and faculty. Also your reports, photos, ownership claims, listing complaints and notifications.'],
  ['What is public', 'Anyone, without logging in, can see a listing’s name, description, category, photos, places and dates. Do not put personal details in these.'],
  ['What is shared', 'Claim answers are visible to you, the finder and administrators. After a claim is approved, the two people can see each other’s name, and email or phone according to their choices.'],
  ['What administrators see', 'Administrators can see account details, including phone numbers, private item details and claims, to run the service and settle disputes.'],
  ['Where it is stored', 'Data and photos are stored with Supabase and the website is hosted on Vercel. Fonts load from Google Fonts. Your browser keeps your login session and theme choice.'],
  ['Items and handovers', 'Arrangements are made between users. The operator cannot guarantee that a report or claim is genuine. Meet in a public place and check ownership before handing anything over.'],
];

export default function Privacy() {
  return (
    <Page narrow title="Privacy and terms">
      <div className="card space-y-5">
        {SECTIONS.map(([title, text]) => <section key={title}><h2 className="font-bold">{title}</h2><p className="mt-1 text-sm">{text}</p></section>)}
        <section>
          <h2 className="font-bold">Deleting your data</h2>
          <p className="mt-1 text-sm">Delete your account from the Profile tab in your dashboard. This permanently removes your profile, reports, photos, claims and notifications. You can also delete individual open reports from their pages.</p>
        </section>
      </div>
    </Page>
  );
}
