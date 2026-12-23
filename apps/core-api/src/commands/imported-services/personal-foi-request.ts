import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const personalFoiRequest: ImportedService = {
  id: 'a1f87566-3fff-410f-8f88-61b0b7615f06',
  content: {
    name: { en: 'Personal Freedom of Information Request' },
    description: {
      en: "Ask for B.C. government records that contain personal information about you, or about someone you have the authority or permission to act for. This can include income assistance, child protection, adoption, corrections, driver fitness or government employment records.\n\nYou can request records held by provincial ministries and some agencies, such as Community Living BC. Crown corporations, school districts, health authorities and the RCMP handle their own requests, so contact them directly.\n\nSome records don't need a formal request. If you were a client of a ministry, you may be able to ask the program you dealt with for forms you gave them or letters they sent you.\n\nA clear request usually takes about 30 business days. It can take longer if you ask for many records, if the request is unclear or if other organizations need to be consulted. Some information may be removed from the records because the law requires or allows it.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfCitizensServices],
    addressee: ['everyone'],
    spatial: ['british-columbia'],
    hasChannel: [
      {
        type: 'online',
        description: {
          en: "Fill out and send your request. Choose personal information when the form asks what you're looking for.",
        },
        sdg: { accessURL: 'https://foirequestform.gov.bc.ca/choose-identity' },
      },
      {
        type: 'online',
        description: { en: 'Read about personal requests, see examples of records and get the mail-in form.' },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/governments/about-the-bc-government/open-government/open-information/freedom-of-information/personal-information-request',
        },
      },
      {
        type: 'email',
        description: { en: 'Send a written request to FOI.Requests@gov.bc.ca.' },
      },
      {
        type: 'mail',
        description: {
          en: 'Mail a written request to: Freedom of Information Request, PO Box 9569, Stn Prov Govt, Victoria BC V8W 9K1. A mail-in form is on the information page.',
        },
      },
    ],
    holdsRequirement: [
      {
        type: 'other',
        description: { en: 'You can ask for records that contain your own personal information.' },
      },
      {
        type: 'family-or-relationship',
        description: {
          en: "To ask for someone else's records, you need proof that you have authority to act for them, or their signed permission. This includes records about a child in your legal care.",
        },
      },
      {
        type: 'other',
        description: { en: 'The records must be held by a B.C. ministry or an agency that this service covers.' },
      },
    ],
    hasInputType: [
      {
        description: {
          en: 'Needed to verify your identity online and get your records electronically. Your account must have an email address on it.',
        },
        sdg: { customName: { en: 'BC Services Card account' } },
      },
      {
        description: {
          en: 'If you apply without a BC Services Card login, you need to verify your identity in person when you pick up your records.',
        },
        sdg: { customName: { en: 'Identification' } },
      },
      {
        description: {
          en: 'Have your full legal name and mailing address ready. Say which ministry or agency holds the records, what they are about and what dates they cover.',
        },
        sdg: { customName: { en: 'Details about you and the records' } },
      },
      {
        description: {
          en: "Only if you're asking for someone else's records. This can be a guardianship declaration, a court order or a signed authorization form. Some ministries have their own form.",
        },
        sdg: { customName: { en: 'Proof of authority or signed permission' } },
      },
    ],
    produces: [
      {
        type: 'record-or-document',
        name: { en: 'Copies of your records' },
        description: {
          en: 'You get them electronically if you verified your identity online. Otherwise, you pick them up in person.',
        },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-833-283-8200',
        contactPage:
          'https://www2.gov.bc.ca/gov/content/governments/about-the-bc-government/open-government/open-information/freedom-of-information/personal-information-request',
        sdg: {
          purpose: { en: 'Questions about your FOI request, toll-free' },
        },
      },
      {
        hasTelephone: '250-387-1321',
        hasEmail: 'FOI.Requests@gov.bc.ca',
        contactPage:
          'https://www2.gov.bc.ca/gov/content/governments/about-the-bc-government/open-government/open-information/freedom-of-information/submit-a-personal-freedom-of-information-request',
        sdg: {
          purpose: { en: 'Questions about your FOI request, Victoria' },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Freedom of Information and Protection of Privacy Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96165_00',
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
