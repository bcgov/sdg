import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const accessmyhealth: ImportedService = {
  id: '49d107d3-abc3-4ec9-945f-8ad257e0d4ca',
  content: {
    name: { en: 'AccessMyHealth' },
    description: {
      en: "AccessMyHealth lets you see health information from Vancouver Coastal Health, Provincial Health Services Authority and Providence Health Care. It covers care at many hospitals, clinics, Urgent and Primary Care Centres and most BC Cancer sites.\n\nYou can:\n- view lab, imaging and pathology results\n- read clinical notes and discharge summaries dated February 4, 2026 or later\n- see your upcoming appointments and add them to your calendar\n- read messages from your care team\n- see your allergies and past procedures\n- ask to view another person's record, or let someone you trust view yours\n\nImaging and pathology results appear 7 days after they are final. Some records are not shown. You cannot book, change or cancel appointments, or reply to messages. Contact your clinic or care team instead.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.vancouverCoastalHealth, ORGANIZATIONS.provincialHealthServicesAuthority],
    addressee: ['everyone'],
    spatial: ['british-columbia'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Sign in with your BC Services Card account to view your health information.' },
        sdg: { accessURL: 'https://www.accessmyhealth.ca' },
      },
      {
        type: 'online',
        description: { en: "Learn how to ask for access to another person's record, or share yours." },
        sdg: { accessURL: 'https://www.accessmyhealth.ca/proxy' },
      },
      {
        type: 'email',
        description: {
          en: "To ask for access to another person's record without using the portal, fill in the proxy request form and email it with any required documents to accessmyhealthROI@vch.ca. The form is on this page.",
        },
        sdg: { accessURL: 'https://www.accessmyhealth.ca/proxy' },
      },
    ],
    holdsRequirement: [
      {
        type: 'age',
        description: { en: 'You must be 12 or older to have your own account.' },
      },
      {
        type: 'residency',
        description: {
          en: "You must be a B.C. resident. People who live outside B.C. cannot get an account for themselves or to view another person's record.",
        },
      },
      {
        type: 'proof-of-identity',
        description: { en: 'You need a valid BC Services Card account.' },
      },
      {
        type: 'other',
        description: {
          en: 'You must have received care from Vancouver Coastal Health, Provincial Health Services Authority or Providence Health Care.',
        },
      },
      {
        type: 'family-or-relationship',
        description: {
          en: 'You can ask for access to the record of a child who is 11 or younger, or of a person 12 or older who cannot make their own health care decisions. An adult who can make their own decisions must agree first. You need your own account.',
        },
      },
    ],
    hasInputType: [
      {
        type: 'bc-services-card',
        description: { en: 'You need the card to set up your BC Services Card account.' },
      },
      {
        description: {
          en: 'Sign in with the BC Services Card app, or with a username and password and a BC Token. You can get a BC Token at a Service BC location.',
        },
        sdg: { customName: { en: 'BC Services Card account' } },
      },
      {
        description: { en: "You need more ID to set up your account, such as a passport or driver's licence." },
        sdg: { customName: { en: 'Photo ID, if your BC Services Card has no photo' } },
      },
      {
        description: {
          en: 'Needed as required when you ask to view the record of a child, or of a person who cannot make their own health care decisions. Examples are a representation agreement, a court order or guardianship papers.',
        },
        sdg: { customName: { en: 'Proof of your relationship or legal authority' } },
      },
    ],
    produces: [
      {
        type: 'record-or-document',
        name: { en: 'Your health information online' },
        description: {
          en: 'You can view and download results, reports and clinical documents from the three health organizations.',
        },
      },
    ],
    contactPoint: [
      {
        hasEmail: 'accessmyhealthsupport@phsa.ca',
        contactPage: 'https://www.accessmyhealth.ca/support',
        openingHours: { en: 'Monday to Friday, 8 am to 4 pm. Closed on statutory holidays.' },
        sdg: {
          purpose: { en: 'Help with using AccessMyHealth' },
        },
      },
      {
        hasEmail: 'accessmyhealthROI@vch.ca',
        contactPage: 'https://www.accessmyhealth.ca/proxy',
        sdg: {
          purpose: { en: "Seeing another person's record, or removing that access" },
        },
      },
      {
        hasTelephone: '1-888-356-2741',
        contactPage: 'https://id.gov.bc.ca/static/help/contact-us.html',
        openingHours: { en: 'Monday to Friday, 7:30 am to 5 pm Pacific Time. Closed on statutory holidays.' },
        sdg: {
          purpose: { en: 'Help with your BC Services Card account, toll-free in Canada and the U.S.' },
        },
      },
      {
        hasTelephone: '604-660-2355',
        contactPage: 'https://id.gov.bc.ca/static/help/contact-us.html',
        openingHours: { en: 'Monday to Friday, 7:30 am to 5 pm Pacific Time. Closed on statutory holidays.' },
        sdg: {
          purpose: { en: 'Help with your BC Services Card account, Lower Mainland or outside Canada and the U.S.' },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Freedom of Information and Protection of Privacy Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96165_00',
      },
      {
        name: { en: 'Infants Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96223_01',
      },
    ],
    sdg: {
      answers: {
        holdsRequirement: 'listed',
        hasInputType: 'listed',
        hasCost: 'none',
      },
    },
  },
};
