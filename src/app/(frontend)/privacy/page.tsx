import type { Metadata } from 'next'
import { JsonLd } from '@/components/seo/json-ld'
import { LegalPage } from '@/components/legal/legal-page'
import { generateWebPageSchema } from '@/lib/utils/breadcrumb-schema'
import { PRIVACY_LASTMOD, PRIVACY_LASTMOD_LABEL } from '@/lib/legal/dates'
import { buildPageMetadata } from '@/lib/seo/resolve-metadata'

const DESCRIPTION =
  'How Lolev Beer collects and uses information on lolev.beer, including analytics, the beer map, donation requests, private-event inquiries, and job applications.'

export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata({
    fallbackTitle: 'Privacy Policy',
    fallbackDescription: DESCRIPTION,
    canonicalPath: '/privacy',
    hubKey: 'privacy',
  })
}

export default function PrivacyPage() {
  const webPageSchema = generateWebPageSchema({
    name: 'Privacy Policy',
    description: DESCRIPTION,
    path: '/privacy',
    dateModified: PRIVACY_LASTMOD,
  })

  return (
    <>
      <JsonLd data={webPageSchema} />
      <LegalPage title="Privacy Policy" lastUpdated={PRIVACY_LASTMOD_LABEL}>
        <section>
          <h2>About this policy</h2>
          <p>
            This policy is about lolev.beer. It covers browsing, the beer map, donation
            requests, private-event inquiries, and job applications.
          </p>
        </section>

        <section>
          <h2>Information we collect</h2>
          <ul>
            <li>
              <strong>Usage.</strong> Pages you visit, device and browser information, and
              approximate location from your IP, through Google Analytics and Vercel Analytics.
            </li>
            <li>
              <strong>Taproom preference.</strong> Which taproom you last picked, saved in
              your browser.
            </li>
            <li>
              <strong>Beer map.</strong> If you use Near Me, your browser may share your
              location so we can sort nearby stores and move the map. We do not keep that
              GPS on our servers. City, ZIP, and address search is sent to Mapbox to geocode.
            </li>
            <li>
              <strong>Donation requests.</strong> Organization and contact name, email, phone,
              mission, event details, and what you are asking for.
            </li>
            <li>
              <strong>Private-event inquiries.</strong> Name, email, phone, preferred and other
              dates, event type, start time and length, number of guests, taproom, how drinks
              and food are handled, the paying company&apos;s name if a company is paying, and
              your note.
            </li>
            <li>
              <strong>Job applications.</strong> Name, email, phone, and your note. We do not
              accept resume files.
            </li>
          </ul>
          <p>
            When you submit a public form, we store a hash of your IP so we can rate-limit
            spam. We do not store the raw IP on the form row.
          </p>
        </section>

        <section>
          <h2>Cookies and local storage</h2>
          <p>
            Google Analytics sets cookies to measure traffic. Vercel Analytics does not use
            cookies. Your taproom choice is stored in localStorage on your device. Staff who sign in to the admin use a session
            cookie. There is no mailing-list form on this site. The homepage Newsletter
            button opens Square, where you can enroll if you want updates.
          </p>
        </section>

        <section>
          <h2>How we use it</h2>
          <p>
            We use this information to run the site, see which pages work, answer donation
            requests, event inquiries and job applications, and prevent spam. We do not sell your
            information.
          </p>
        </section>

        <section>
          <h2>Who we share it with</h2>
          <p>We share information with the services that run the site, including:</p>
          <ul>
            <li>Google Analytics and Vercel Analytics, to measure traffic.</li>
            <li>
              Mapbox, to draw the beer map, serve map tiles, and geocode city, ZIP, and
              address search. If you use Near Me, Mapbox sees the map around your location.
              Search text is sent to Mapbox Geocoding.
            </li>
            <li>
              Sentry, for error reports and sampled performance timings (page URLs and load
              times) so we can debug problems. No session recording.
            </li>
            <li>
              Square, if you use the homepage Newsletter link. That mailing-list form is on
              Square, not this site.
            </li>
            <li>
              Square, if we invoice you for a private event. We send your name, email, company
              name and booking details. You pay on Square&apos;s page; we never see your card.
            </li>
            <li>
              Slack, to notify staff about form submissions. For private events, we send your
              answers, including your name, email, phone number and note, so our events team
              can prepare a quote and reply. Donation and job notifications do not include
              your email or phone.
            </li>
            <li>Our hosting provider, to serve the website.</li>
            <li>Anyone we must tell if the law requires it.</li>
          </ul>
          <p>
            We store donation requests, private-event inquiries and job applications in our
            staff inbox so we can reply.
          </p>
        </section>

        <section>
          <h2>Age</h2>
          <p>This website is for people 21 and older.</p>
        </section>

        <section>
          <h2>Your choices</h2>
          <p>
            Email{' '}
            <a href="mailto:info@lolev.beer">info@lolev.beer</a> to ask what we have, to
            correct it, or to ask us to delete a donation request, private-event inquiry or
            job application. You can also block Analytics cookies in your browser.
          </p>
        </section>

        <section>
          <h2>Contact</h2>
          <p>
            Lolev Beer ·{' '}
            <a href="mailto:info@lolev.beer">info@lolev.beer</a>
          </p>
        </section>
      </LegalPage>
    </>
  )
}
