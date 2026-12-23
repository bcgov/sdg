import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const landTitleAndSurveyAuthority: ImportedService = {
  id: '9dd71381-106f-4592-9c59-766f0e02baae',
  content: {
    name: { en: 'Land Title and Survey Authority' },
    description: {
      en: "The Land Title and Survey Authority (LTSA) runs B.C.'s land title and survey systems. A title shows who owns a property and the charges registered against it, such as a mortgage.\n\nYou can use its services to:\n- change your mailing address or name on a title\n- move ownership to the surviving owners after a joint tenant dies\n- file a claim of builders lien\n- order a copy of a title, document or plan\n\nYou can fill out these change applications online, then submit them online, by mail or in person by appointment. Some other changes use a paper form. If you have paid off a mortgage, your lender will usually file the form to remove it.\n\nLTSA staff can't give legal advice, fill out forms for you or search titles by phone or email. LTSA recommends that you talk to a legal professional before you change a title.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.bcLandTitleAndSurveyAuthority],
    addressee: ['everyone'],
    spatial: ['british-columbia'],
    isGroupedBy: ['moving', 'death-of-a-family-member'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Choose the change you want to make to a title and start the application.' },
        sdg: { accessURL: 'https://ltsa.ca/guides-for-making-changes-to-title/' },
      },
      {
        type: 'online',
        description: { en: 'Find out how to order a current title with an LTSA Explorer account.' },
        sdg: { accessURL: 'https://ltsa.ca/property-owners/how-can-i/search-for-a-title/' },
      },
      {
        type: 'mail',
        description: {
          en: 'Mail a printed and signed application, or a request for a State of Title Certificate, to: LTSA Land Title Office, Suite 500, 11 Eighth Street, New Westminster, BC V3M 3N7. Do not send cash.',
        },
      },
      {
        type: 'in-person',
        description: {
          en: 'Visit the land title office in Victoria, New Westminster or Kamloops. You must book an appointment first by calling 1-877-577-5872. Cash is not accepted.',
        },
        openingHours: { en: 'Monday to Friday, 9:00 am to 3:00 pm, by appointment only' },
        sdg: { accessURL: 'https://ltsa.ca/contact-us/' },
      },
    ],
    holdsRequirement: [
      {
        type: 'other',
        description: {
          en: 'You can apply to change an address or name if you own the property, or if the owner has given you permission to apply for them.',
        },
      },
      {
        type: 'family-or-relationship',
        description: {
          en: 'To move ownership to surviving owners after a death, the owners must be individuals listed on the title as joint tenants.',
        },
      },
      {
        type: 'other',
        description: {
          en: 'You must use a legal professional for an ownership change if any owner on the title is a corporation, a trustee of a trust or a partner in a limited partnership.',
        },
      },
    ],
    hasInputType: [
      {
        description: {
          en: 'A nine-digit number that identifies the property. Find it on your property assessment notice or by searching the address on the BC Assessment website. You cannot search for a title by street address.',
        },
        sdg: { customName: { en: 'Parcel identifier (PID)' } },
      },
      {
        description: {
          en: 'Needed to prove who you are and sign when you submit online. Without it, submit by mail or in person.',
        },
        sdg: { customName: { en: 'BC Services Card app' } },
      },
      {
        description: {
          en: 'Enter owner names exactly as they appear on the title. Order a copy of the title if you are not sure.',
        },
        sdg: { customName: { en: 'Owner names as shown on the title' } },
      },
      {
        description: {
          en: 'For a name change only. Use originals that link every name change, such as a marriage certificate or certificate of change of name. Scan them if you apply online.',
        },
        sdg: { customName: { en: 'Original name change documents' } },
      },
      {
        description: {
          en: 'Only to move ownership to a surviving joint tenant. You need an original death certificate or grant of probate.',
        },
        sdg: { customName: { en: 'Proof of death' } },
      },
      {
        description: { en: 'Only to order a document or plan. The number is usually listed on the title.' },
        sdg: { customName: { en: 'Document or plan number' } },
      },
    ],
    hasCost: [
      {
        hasValue: 0,
        description: { en: 'Change a mailing address on a title.' },
      },
      {
        hasValue: 0,
        description: { en: 'File a claim of builders lien.' },
      },
      {
        hasValue: 83.82,
        description: { en: 'Change a name on a title or register a change of ownership, for each parcel.' },
      },
      {
        hasValue: 33.53,
        description: { en: 'Cancel a charge, such as a paid-off mortgage.' },
      },
      {
        hasValue: 11.06,
        description: { en: 'Order a title search.' },
      },
      {
        hasValue: 17.78,
        description: { en: 'Order a document or plan.' },
      },
      {
        hasValue: 16.76,
        description: { en: 'Order a State of Title Certificate, for each parcel.' },
      },
      {
        description: {
          en: 'A service charge plus GST is added when you search or file with an LTSA account, and when you submit a paid application online.',
        },
      },
    ],
    produces: [
      {
        type: 'registration',
        name: { en: 'Updated land title' },
        description: {
          en: 'An online address change is often registered in 2 business days. Mailed or in-person address changes, and most name and ownership applications, typically take 10 to 15 business days.',
        },
      },
      {
        type: 'record-or-document',
        name: { en: 'Copy of a title, document or plan' },
      },
      {
        type: 'certificate',
        name: { en: 'State of Title Certificate' },
        description: { en: 'A copy of the title that the land title office certifies as correct when it is issued.' },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-877-577-5872',
        contactPage: 'https://ltsa.ca/contact-us/online-request/',
        openingHours: { en: 'Monday to Friday, 9:00 am to 4:00 pm. Closed weekends.' },
        sdg: {
          purpose: { en: 'General help, toll-free' },
        },
      },
      {
        hasTelephone: '604-630-9630',
        contactPage: 'https://ltsa.ca/contact-us/',
        openingHours: { en: 'Monday to Friday, 9:00 am to 4:00 pm. Closed weekends.' },
        sdg: {
          purpose: { en: 'General help, Greater Vancouver' },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Land Title Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96250_00',
      },
      {
        name: { en: 'Land Title and Survey Authority Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/04066_01',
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
