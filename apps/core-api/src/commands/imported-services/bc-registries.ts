import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const bcRegistries: ImportedService = {
  id: '518df570-1cd8-4ca6-9b22-e7476543b0da',
  content: {
    name: { en: 'BC Registries' },
    description: {
      en: "BC Registries keeps the official records of businesses, societies, cooperatives, personal property claims and manufactured homes in B.C.\n\nYou can use it to:\n- request a name for a business or organization\n- start a business, society or cooperative, and keep its records up to date\n- search for or order copies of business and organization records\n- search for or register a lien, which is a legal claim on personal property such as a car, boat or trailer\n- register, search for or update the record of a manufactured home\n\nDifferent tasks use different online systems. The BC Registry application covers benefit companies, cooperatives, sole proprietorships and general partnerships. Limited companies file through Corporate Online, and societies through Societies Online.\n\nStaff can't give you business or legal advice.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfCitizensServices],
    addressee: ['everyone', 'businesses', 'non-profit-organizations'],
    spatial: ['british-columbia'],
    isGroupedBy: ['starting-a-business'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Log in or create an account in the BC Registry application.' },
        sdg: { accessURL: 'https://www.bcregistry.gov.bc.ca/' },
      },
      {
        type: 'online',
        description: {
          en: 'Read about each registry and find the right online system for your task, including Corporate Online for limited companies.',
        },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/governments/organizational-structure/ministries-organizations/ministries/citizens-services/bc-registries-online-services',
        },
      },
      {
        type: 'in-person',
        description: {
          en: 'Submit forms, search requests and fees at a participating Service BC location. This is also a way to search for a lien if you do not have a premium online account. Bring government-issued ID and your completed form for filings. The Vancouver, Surrey and Burnaby locations do not take BC Registries filings.',
        },
      },
      {
        type: 'mail',
        description: {
          en: 'Mail a request for business records or a personal property search, with a cheque or money order payable to the Minister of Finance. Contact the helpdesk first for the exact cost of business records. Mail to: BC Registries, PO Box 9431 Stn Prov Govt, Victoria, BC V8W 9V3.',
        },
      },
    ],
    hasInputType: [
      {
        description: { en: 'One way to log in to the BC Registry application, and the one BC Registries recommends.' },
        sdg: { customName: { en: 'BC Services Card app' } },
      },
      {
        description: {
          en: 'Another way to log in if you do not use the app. You pick up the BC Token device at a Service BC location.',
        },
        sdg: { customName: { en: 'BC Token' } },
      },
      {
        description: {
          en: 'Another way to log in. You also need an authenticator app. Account administrators who use a BCeID need a notarized identity affidavit.',
        },
        sdg: { customName: { en: 'Basic or Business BCeID' } },
      },
      {
        description: { en: 'Needed to set up the BC Services Card app or to file forms at a Service BC location.' },
        sdg: { customName: { en: 'Government-issued ID' } },
      },
      {
        description: {
          en: 'A credit card works for most online payments. Some accounts can also use pre-authorized debit, online banking or BC OnLine.',
        },
        sdg: { customName: { en: 'Payment method' } },
      },
    ],
    hasCost: [
      {
        hasValue: 30,
        description: { en: 'Request and reserve a business name.' },
      },
      {
        hasValue: 70,
        description: {
          en: 'Register a sole proprietorship or general partnership. This is $40 plus the $30 name fee.',
        },
      },
      {
        hasValue: 380,
        description: { en: 'Incorporate a B.C. limited company. This is $350 plus the $30 name fee.' },
      },
      {
        hasValue: 130,
        description: { en: 'Incorporate a society. This is $100 plus the $30 name fee.' },
      },
      {
        hasValue: 280,
        description: { en: 'Incorporate a cooperative association. This is $250 plus the $30 name fee.' },
      },
      {
        hasValue: 43.39,
        description: { en: 'File an annual report for a company.' },
      },
      {
        hasValue: 40,
        description: { en: 'File an annual report for a society.' },
      },
      {
        hasValue: 35,
        description: {
          en: 'Order a certificate of good standing, certificate of status or letter under seal. This is $25 plus a $10 search fee.',
        },
      },
      {
        hasValue: 10,
        description: { en: 'Have staff search the Personal Property Registry.' },
      },
      {
        hasValue: 5,
        description: {
          en: 'Register a security agreement or commercial lien online, for each year of a 1 to 25 year registration. A $1.50 operator fee plus tax may be added.',
        },
      },
      {
        hasValue: 100,
        description: { en: 'Optional priority service, on top of the regular fee.' },
      },
    ],
    produces: [
      {
        type: 'registration',
        name: { en: 'Business, society or cooperative registration' },
      },
      {
        type: 'registration',
        name: { en: 'Personal property or manufactured home registration' },
      },
      {
        type: 'certificate',
        name: { en: 'Certificate of good standing or certificate of status' },
        description: { en: 'Shows that an organization is up to date with its filings, or that it is active.' },
      },
      {
        type: 'record-or-document',
        name: { en: 'Search results and copies of records' },
        description: { en: 'Business summaries, filed documents and lien search results.' },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-877-526-1526',
        hasEmail: 'BCRegistries@gov.bc.ca',
        contactPage:
          'https://www2.gov.bc.ca/gov/content/governments/organizational-structure/ministries-organizations/ministries/citizens-services/bc-registries-online-services',
        openingHours: { en: 'Monday to Friday, 9:00 am to 4:00 pm' },
        sdg: {
          purpose: { en: 'General help, toll-free' },
        },
      },
      {
        hasTelephone: '250-387-7848',
        openingHours: { en: 'Monday to Friday, 9:00 am to 4:00 pm' },
        sdg: {
          purpose: { en: 'General help, Victoria' },
        },
      },
      {
        hasTelephone: '1-877-370-1033',
        contactPage:
          'https://www2.gov.bc.ca/gov/content/employment-business/business/managing-a-business/permits-licences/news-updates/modernization-updates/using-the-business-registry',
        sdg: {
          purpose: { en: 'Logging in and setting up an account' },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Business Corporations Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/02057_00',
      },
      {
        name: { en: 'Societies Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/15018_01',
      },
      {
        name: { en: 'Cooperative Association Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/99028_01',
      },
      {
        name: { en: 'Partnership Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96348_01',
      },
      {
        name: { en: 'Personal Property Security Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/00_96359_01',
      },
      {
        name: { en: 'Manufactured Home Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/03075_01',
      },
    ],
    sdg: {
      answers: {
        holdsRequirement: 'depends',
        hasInputType: 'listed',
        hasCost: 'listed',
      },
    },
  },
};
