import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const courtServicesOnline: ImportedService = {
  id: 'd7b276a5-cbc7-4873-b47c-e0672c4ca78c',
  content: {
    name: { en: 'Court Services Online' },
    description: {
      en: "Court Services Online is B.C.'s electronic court registry. You can use it to:\n- search Provincial Court and Supreme Court civil files, Court of Appeal files, and Provincial Court traffic and criminal files\n- view, print or buy copies of some court documents\n- see daily court lists\n- file civil court documents at any registry in B.C.\n\nYou can search without an account. You need an account to file documents.\n\nSome files have limited details or are not shown, such as adoption files, Supreme Court criminal files, Provincial Court family files and files from before 1989. You cannot file Supreme Court probate documents here.\n\nThe registry must accept your document before it is filed. If it is accepted, a document received by 4 pm on a business day counts as filed that day, and a later one counts as filed the next business day. The site cannot give you legal advice.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfAttorneyGeneral],
    addressee: ['everyone'],
    spatial: ['british-columbia'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Search court files, see court lists or file documents.' },
        sdg: { accessURL: 'https://justice.gov.bc.ca/cso' },
      },
      {
        type: 'online',
        description: { en: 'Register for an account so you can file documents.' },
        sdg: { accessURL: 'https://justice.gov.bc.ca/cso/register.do' },
      },
      {
        type: 'in-person',
        description: { en: 'File documents at a staffed court registry, without the online service fee.' },
        openingHours: {
          en: 'Staffed registries: Monday to Friday, 9 am to 4 pm. Closed statutory holidays, Easter Monday and Boxing Day.',
        },
        sdg: { accessURL: 'https://www2.gov.bc.ca/gov/content/justice/courthouse-services/courthouse-locations' },
      },
    ],
    holdsRequirement: [
      {
        type: 'other',
        description: { en: 'To search: anyone can search. You do not need an account.' },
      },
      {
        type: 'other',
        description: {
          en: 'To file documents: you must be a registered user and accept the electronic services agreement.',
        },
      },
      {
        type: 'other',
        description: {
          en: 'To see a Supreme Court family file: only the parties and their lawyers can ask for online access.',
        },
      },
    ],
    hasInputType: [
      {
        description: {
          en: 'Needed to file documents. Use a BC Services Card, a Basic or Business BCeID, or a premium BC Registries and Online Services account.',
        },
        sdg: { customName: { en: 'Account to log in' } },
      },
      {
        description: {
          en: 'To pay fees. You can use Visa, Visa Debit, Mastercard, Mastercard Debit or American Express. To file documents, register your payment method in your account first.',
        },
        sdg: { customName: { en: 'Credit card or premium BC Registries account' } },
      },
      {
        description: { en: 'Needed to file documents. Use the forms set out in the court rules.' },
        sdg: { customName: { en: 'Your court documents as PDF files' } },
      },
    ],
    hasCost: [
      {
        hasValue: 0,
        description: {
          en: 'Search for files, view Provincial Court criminal and traffic file details, or see daily court lists.',
        },
      },
      {
        hasValue: 6,
        description: { en: 'View the details of one civil file.' },
      },
      {
        hasValue: 6,
        description: { en: 'View and print the electronic documents in a file, for each file.' },
      },
      {
        hasValue: 6,
        description: { en: 'Print a summary report of a file.' },
      },
      {
        hasValue: 10,
        description: { en: 'Buy a copy of a document online, for each document.' },
      },
      {
        hasValue: 7,
        description: {
          en: 'File a package of documents for one case. You pay this even if the package is rejected, and again if you resubmit it. The fee is not charged to users with indigent status.',
        },
      },
      {
        description: {
          en: 'Court filing fees set by the court rules are extra. They are charged when registry staff process your document.',
        },
      },
      {
        hasValue: 6,
        description: { en: 'Request a monthly statement.' },
      },
    ],
    produces: [
      {
        type: 'record-or-document',
        name: { en: 'Court file details and documents' },
        description: { en: 'What you can see depends on the type of file and any access limits.' },
      },
      {
        type: 'record-or-document',
        name: { en: 'Filed court documents' },
        description: { en: 'You can get your filed copy from your account once the registry accepts it.' },
      },
    ],
    contactPoint: [
      {
        hasEmail: 'Courts.CSO@gov.bc.ca',
        contactPage: 'https://justice.gov.bc.ca/cso/about/index.do',
        openingHours: { en: 'Monday to Friday, 8:30 am to 4:30 pm. Closed statutory holidays.' },
        sdg: {
          purpose: { en: 'Help with Court Services Online' },
        },
      },
      {
        hasTelephone: '1-800-663-6102',
        sdg: {
          purpose: { en: 'Help with a BC Registries and Online Services account, toll-free in Canada' },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Supreme Court Civil Rules' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/168_2009_00',
      },
      {
        name: { en: 'Supreme Court Family Rules' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/169_2009_00',
      },
      {
        name: { en: 'Small Claims Rules' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/261_93_00',
      },
      {
        name: { en: 'Court of Appeal Rules' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/120_2022',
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
