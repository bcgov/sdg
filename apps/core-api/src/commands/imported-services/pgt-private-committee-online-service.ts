import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const pgtPrivateCommitteeOnlineService: ImportedService = {
  id: '0e401b66-ba16-47cb-8cac-52c4b4640d60',
  content: {
    name: { en: 'Public Guardian and Trustee: Private Committee Online Service' },
    description: {
      en: "If the court has appointed you as private committee for an adult who can't manage their own affairs, use this service to report to the Public Guardian and Trustee (PGT). Private committees are most often family members or friends.\n\nWith an online account, you can:\n- submit your accounts for review\n- pay fees\n- send documents\n- ask for access to restricted assets\n- share and complete forms with a co-committee\n\nA committee of estate must submit accounts at regular intervals. Your first reporting period ends on the last day of the month, one year after you were appointed. The PGT sends you a letter that says when your accounts are due and whether to send a full or limited accounting. The first one is always a full accounting.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.publicGuardianAndTrusteeOfBritishColumbia],
    addressee: ['parents-and-caregivers'],
    spatial: ['british-columbia'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Register or log in to submit accounts, pay fees and send documents.' },
        sdg: { accessURL: 'https://www.trustee.bc.ca/referrals-submissions/private-committee-online-service' },
      },
      {
        type: 'online',
        description: { en: 'Read how account reviews work and what to send.' },
        sdg: { accessURL: 'https://www.trustee.bc.ca/adults/private-committee-resources/submitting-your-accounts' },
      },
      {
        type: 'mail',
        description: {
          en: "If you can't submit online, download the forms from the service page and mail them to the PGT.",
        },
      },
    ],
    holdsRequirement: [
      {
        type: 'other',
        description: {
          en: "You must be a private committee, which means the court appointed you to manage the affairs of an adult who can't manage them on their own.",
        },
      },
      {
        type: 'proof-of-identity',
        description: { en: 'You need a BC Services Card Account to register and log in.' },
      },
    ],
    hasInputType: [
      {
        description: { en: 'Needed to register and each time you log in.' },
        sdg: { customName: { en: 'BC Services Card Account' } },
      },
      {
        description: { en: 'A valid email address, needed to register.' },
        sdg: { customName: { en: 'Email address' } },
      },
      {
        description: { en: 'The file number for each adult you are committee for, needed to register.' },
        sdg: { customName: { en: 'PGT file number' } },
      },
      {
        description: {
          en: "Records of the adult's assets, debts, income and expenses, such as statements and receipts. A full accounting needs copies of supporting documents. A limited accounting needs few.",
        },
        sdg: { customName: { en: 'Records and supporting documents' } },
      },
      {
        description: {
          en: 'Needed for a full accounting. You swear it in front of a commissioner for affidavits, such as a lawyer or notary.',
        },
        sdg: { customName: { en: 'Sworn affidavit' } },
      },
    ],
    hasCost: [
      {
        hasValue: 0,
        description: { en: "Account review when the adult's assets are under $25,000." },
      },
      {
        hasValue: 125,
        description: {
          en: "Account review when the adult's assets are $25,000 to $100,000. Review fees are for each 12-month period reviewed, are paid from the adult's estate and have 5% GST added.",
        },
      },
      {
        hasValue: 250,
        description: {
          en: "Account review when the adult's assets are $100,000 to $300,000, for each 12-month period, plus GST.",
        },
      },
      {
        hasValue: 325,
        description: {
          en: "Account review when the adult's assets are $300,000 to $500,000, for each 12-month period, plus GST.",
        },
      },
      {
        hasValue: 500,
        description: {
          en: "Account review when the adult's assets are more than $500,000, for each 12-month period, plus GST.",
        },
      },
    ],
    produces: [
      {
        type: 'certificate',
        name: { en: 'Certificate that your accounts are passed' },
        description: {
          en: "You get this if the review is successful. If you asked for a committee fee, it also says how much you can take from the adult's estate.",
        },
      },
      {
        type: 'decision',
        name: { en: 'Result of your account review' },
        description: { en: 'The PGT tells you the result, when your next accounts are due and which type to send.' },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '604-660-1500',
        hasEmail: 'PCSAdmin@trustee.bc.ca',
        contactPage: 'https://www.trustee.bc.ca/contact-us',
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Patients Property Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96349_01',
      },
      {
        name: { en: 'Public Guardian and Trustee Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96383_01',
      },
      {
        name: { en: 'Public Guardian and Trustee Fees Regulation' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/312_2000',
      },
    ],
    sdg: {
      answers: {
        holdsRequirement: 'listed',
        hasInputType: 'listed',
        hasCost: 'listed',
      },
    },
  },
};
