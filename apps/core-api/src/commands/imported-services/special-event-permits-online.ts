import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const specialEventPermitsOnline: ImportedService = {
  id: 'dc8c5bf9-f25e-4456-bd58-21a9a9021e75',
  content: {
    name: { en: 'Special Event Permits Online' },
    description: {
      en: 'Apply for a liquor Special Event Permit. You need one to sell or serve liquor at an event in a public place, such as a wedding in a rented hall, a beer garden or a fundraiser. You do not need one to serve liquor at a private residence, but you cannot sell liquor there.\n\nYou can use the site to:\n- apply and pay for a permit\n- check the status of your application\n- withdraw an application or permit\n\nApply 4 to 6 weeks before your event. Events that do not need a review by police or the Liquor and Cannabis Regulation Branch are approved automatically. Other approvals take longer, depending on the size and complexity of the event. Local police review events with 500 or more people and events with liquor service outside standard hours.',
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfAgricultureAndFood],
    addressee: ['everyone', 'businesses', 'non-profit-organizations'],
    spatial: ['british-columbia'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Apply, pay, check your status or withdraw an application.' },
        sdg: { accessURL: 'https://justice.gov.bc.ca/lcrb/sep' },
      },
      {
        type: 'online',
        description: { en: 'Read the rules, fees and steps before you apply.' },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/employment-business/business/liquor-regulation-licensing/liquor-licence-permits/apply-for-liquor-licence-permit/apply-for-liquor-special-event-permit',
        },
      },
    ],
    holdsRequirement: [
      {
        type: 'age',
        description: { en: 'You must be 19 or older to be the permit holder.' },
      },
      {
        type: 'family-or-relationship',
        description: {
          en: 'For a family event, such as a wedding or birthday, you must be a family member or a close friend of the family. Only invited guests can attend.',
        },
      },
      {
        type: 'other',
        description: {
          en: 'For a public event, or a private social event, you must apply for a corporation, partnership or sole proprietorship, or as the representative of an unincorporated organization.',
        },
      },
      {
        type: 'education',
        description: {
          en: 'You must hold valid Serving It Right or Special Event Server certification before the event. For events with 500 or more people, it must be Serving It Right. You can apply before you finish the training.',
        },
      },
      {
        type: 'other',
        description: {
          en: 'You must be at the event the whole time liquor is served, and you must not drink liquor there.',
        },
      },
      {
        type: 'other',
        description: {
          en: 'For an event on land or premises owned by a local government, a First Nation, or the provincial or federal government, you must have its written permission.',
        },
      },
      {
        type: 'other',
        description: {
          en: 'One applicant can generally get up to 24 permits a year, unless you are given an exemption.',
        },
      },
    ],
    hasInputType: [
      {
        type: 'bc-services-card',
        description: {
          en: 'To log in if you are a B.C. resident applying for yourself, or for an unincorporated or non-profit organization. A sole proprietor can use this or a BCeID.',
        },
      },
      {
        description: {
          en: 'To log in if you are a corporation, partnership, non-profit corporation or sole proprietor, or if you do not live in B.C.',
        },
        sdg: { customName: { en: 'BCeID' } },
      },
      {
        description: {
          en: 'Have your certificate number ready if you already have one. You must have it at the event for inspection.',
        },
        sdg: { customName: { en: 'Serving It Right or Special Event Server certificate' } },
      },
      {
        description: {
          en: 'The name, description, date, time and location of the event, how many people you expect, and the drink prices.',
        },
        sdg: { customName: { en: 'Event details' } },
      },
      {
        description: {
          en: 'How many people can safely use the space. Ask the owner or landlord of a private space, or the municipality or fire department for a public space.',
        },
        sdg: { customName: { en: 'Occupant load of the venue' } },
      },
      {
        description: {
          en: 'Needed if a business corporation, partnership or sole proprietorship is holding the event.',
        },
        sdg: { customName: { en: 'Business number' } },
      },
      {
        description: {
          en: 'Needed for events on government or First Nation land or premises. Keep it at the event for inspection.',
        },
        sdg: { customName: { en: 'Written permission from the local authority' } },
      },
      {
        description: {
          en: 'A simple floor plan or map of the liquor service area. You do not upload it, but you must have it at the event.',
        },
        sdg: { customName: { en: 'Site plan' } },
      },
    ],
    hasCost: [
      {
        hasValue: 100,
        description: { en: 'Public special event, for each day and location. Paid fees are not refundable.' },
      },
      {
        hasValue: 25,
        description: {
          en: 'Private special event, including a family event, for each day and location. Paid fees are not refundable.',
        },
      },
      {
        description: {
          en: 'If you will sell liquor for more than you paid for it, you also prepay an amount equal to 10% provincial sales tax on the markup. The application works out the amount.',
        },
      },
    ],
    produces: [
      {
        type: 'permit',
        name: { en: 'Liquor Special Event Permit' },
        description: {
          en: 'Lets you sell or serve liquor at your event. It is issued after your application is approved and you have paid.',
        },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-866-209-2111',
        hasEmail: 'LCRB.SEP@gov.bc.ca',
        contactPage:
          'https://www2.gov.bc.ca/gov/content/employment-business/business/liquor-regulation-licensing/liquor-licence-permits/apply-for-liquor-licence-permit/apply-for-liquor-special-event-permit/get-help',
        openingHours: { en: 'Monday to Friday, 9 am to 4 pm Pacific time. Closed weekends and holidays.' },
        sdg: {
          purpose: { en: 'Help with your permit application, toll-free' },
        },
      },
      {
        hasTelephone: '250-952-5787',
        openingHours: { en: 'Monday to Friday, 9 am to 4 pm Pacific time. Closed weekends and holidays.' },
        sdg: {
          purpose: { en: 'Help with your permit application, Victoria' },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Liquor Control and Licensing Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/15019',
      },
      {
        name: { en: 'Liquor Control and Licensing Regulation' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/241_2016',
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
