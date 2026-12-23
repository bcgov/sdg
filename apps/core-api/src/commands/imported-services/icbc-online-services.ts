import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const icbcOnlineServices: ImportedService = {
  id: 'f7b4e31b-f13f-4d3b-911d-2b695f2a136d',
  content: {
    name: { en: 'ICBC Online Services' },
    description: {
      en: "Use ICBC's website to look after your personal Autoplan vehicle insurance and your claims. You can:\n\n- renew an eligible personal policy\n- estimate the cost of adding drivers or changing your optional ICBC coverage\n- view and print your insurance documents\n- submit an odometer reading\n- report a claim, check its details and upload documents\n\nAn online renewal takes about 10 minutes on average. You can't log in or finish a renewal between midnight and 5 a.m., and you must be in Canada or the United States. If your policy expires before you renew, you have no coverage. There is no grace period.\n\nTo buy a new policy, change or cancel an active one, or change your optional coverage, contact an Autoplan broker. What you pay for insurance depends on your policy.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.insuranceCorporationOfBritishColumbia],
    addressee: ['everyone'],
    spatial: ['british-columbia'],
    hasChannel: [
      {
        type: 'online',
        description: { en: "ICBC's website, with links to each online service." },
        sdg: { accessURL: 'https://www.icbc.com/' },
      },
      {
        type: 'online',
        description: { en: 'Renew your insurance: check if your policy is eligible and start your renewal.' },
        openingHours: { en: 'Every day from 5 a.m. to midnight' },
        sdg: { accessURL: 'https://www.icbc.com/insurance/buy-renew-cancel/renew-your-insurance-online' },
      },
      {
        type: 'online',
        description: { en: 'Prepare an insurance estimate for changes to your current policy.' },
        sdg: { accessURL: 'https://www.icbc.com/insurance/buy-renew-cancel/prepare-an-estimate' },
      },
      {
        type: 'online',
        description: { en: 'Report a claim.' },
        openingHours: { en: '24 hours a day' },
        sdg: { accessURL: 'https://www.icbc.com/claims/report-view/Report-a-claim-online' },
      },
      {
        type: 'online',
        description: { en: 'Manage a claim you already reported: see its details and upload documents.' },
        sdg: { accessURL: 'https://www.icbc.com/claims/report-view/check-claim-status' },
      },
      {
        type: 'phone',
        description: {
          en: 'Report a claim by phone. Call 604-520-8222 in the Lower Mainland or 1-800-910-4222 from elsewhere in B.C., Canada and the U.S.',
        },
        openingHours: { en: 'Every day, 8 a.m. to 8 p.m.' },
      },
      {
        type: 'in-person',
        description: {
          en: 'Visit an Autoplan broker to buy, renew, change or cancel a policy. You can also renew with a broker by phone.',
        },
        sdg: { accessURL: 'https://www.icbc.com/locators/autoplan-broker' },
      },
    ],
    holdsRequirement: [
      {
        type: 'other',
        description: { en: 'To renew online, you need an active personal policy that expires in 44 days or less.' },
      },
      {
        type: 'other',
        description: {
          en: 'To renew online, your vehicle must have only one owner. A leased vehicle can qualify if it has only one lessee and the policy took effect on or after January 6, 2025.',
        },
      },
      {
        type: 'other',
        description: {
          en: "You can't renew online for a motorcycle, trailer, collector vehicle or company-owned or company-leased vehicle, or if you have a commercial policy. Contact an Autoplan broker.",
        },
      },
      {
        type: 'other',
        description: {
          en: "You can't renew online if you want to add, remove or change your optional ICBC coverage, or if you owe ICBC an outstanding debt. Other limits can also apply.",
        },
      },
      {
        type: 'other',
        description: {
          en: 'To prepare an estimate online, you need a current Autoplan policy. Contact an Autoplan broker if you want an estimate for a new, commercial or fleet policy.',
        },
      },
      {
        type: 'licence-or-registration',
        description: {
          en: "If you don't have a B.C. driver's licence and an Autoplan policy, contact an Autoplan broker for an estimate.",
        },
      },
      {
        type: 'other',
        description: {
          en: "You can start a claim online if you are the vehicle's registered owner, principal driver or lessee. Other drivers, passengers, pedestrians, cyclists, witnesses and owners of damaged property are asked to call.",
        },
      },
    ],
    hasInputType: [
      {
        description: {
          en: 'For renewals, use the BC Services Card app or the Interac verification service through your bank. Set this up a few days before you renew, because the first identity check can take up to a few days.',
        },
        sdg: { customName: { en: 'Secure sign-in' } },
      },
      {
        type: 'drivers-licence',
        description: {
          en: "For renewals, the birth date and B.C. driver's licence number of any driver you want to add to your policy.",
        },
      },
      {
        description: {
          en: 'Only if you want to be considered for a usage-based discount when you renew. You need two readings, submitted a year apart.',
        },
        sdg: { customName: { en: 'Odometer reading' } },
      },
      {
        description: {
          en: 'For renewals, a credit card to pay in full (Visa, Mastercard or American Express), or your bank account information to pay in instalments.',
        },
        sdg: { customName: { en: 'Payment details' } },
      },
    ],
    produces: [
      {
        type: 'record-or-document',
        name: { en: 'Insurance documents' },
        description: {
          en: 'After you pay for an online renewal, ICBC emails you a printable PDF. Keep a printed copy in your vehicle at all times.',
        },
      },
      {
        type: 'information',
        name: { en: 'Insurance estimate' },
        description: { en: 'Shows how adding drivers or changing optional coverage could change what you pay.' },
      },
      {
        type: 'registration',
        name: { en: 'Claim report' },
        description: { en: 'After you report a claim, you can sign in to see its details and add documents.' },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '604-661-2800',
        contactPage: 'https://www.icbc.com/about-icbc/contact-us',
        openingHours: { en: 'Monday to Friday, 8 a.m. to 6 p.m. Saturday, 9 a.m. to 5 p.m. Closed Sunday.' },
        sdg: {
          purpose: { en: 'Insurance questions, Lower Mainland' },
        },
      },
      {
        hasTelephone: '1-800-663-3051',
        openingHours: { en: 'Monday to Friday, 8 a.m. to 6 p.m. Saturday, 9 a.m. to 5 p.m. Closed Sunday.' },
        sdg: {
          purpose: { en: 'Insurance questions, elsewhere in B.C., Canada and the U.S.' },
        },
      },
      {
        hasTelephone: '604-520-8222',
        openingHours: { en: 'Every day, 8 a.m. to 8 p.m.' },
        sdg: {
          purpose: { en: 'Claims, Lower Mainland' },
        },
      },
      {
        hasTelephone: '1-800-910-4222',
        openingHours: { en: 'Every day, 8 a.m. to 8 p.m.' },
        sdg: {
          purpose: { en: 'Claims, elsewhere in B.C., Canada and the U.S.' },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Insurance (Vehicle) Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96231_01',
      },
    ],
    sdg: {
      answers: {
        holdsRequirement: 'listed',
        hasInputType: 'listed',
        hasCost: 'depends',
      },
    },
  },
};
