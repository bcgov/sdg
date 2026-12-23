import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const bcParksDayUsePass: ImportedService = {
  id: 'aea42cb9-2de6-4ab1-a47e-70abe2df63db',
  content: {
    name: { en: 'BC Parks Day-Use Pass' },
    description: {
      en: 'Some popular B.C. parks need a day-use pass at their busiest times of year. Passes are free. You book them online with a BC Parks account.\n\nParks that use passes:\n- Mount Seymour, in the winter (one pass for each vehicle)\n- Golden Ears, in the summer (one pass for each vehicle)\n- Garibaldi, in the summer at the Diamond Head, Rubble Creek and Cheakamus Lake trailheads (one pass for each vehicle)\n- Joffre Lakes (Pipi7íyekw), from spring to fall (one pass for each person)\n\nDates, days of the week and time slots differ by park. Check the BC Parks day-use pass page before you go. Booking opens at 7 am Pacific time, two days before your visit. Your pass comes by email. Save or print it before you leave, because cell service in the parks is limited.',
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfEnvironmentAndParks],
    addressee: ['everyone'],
    spatial: ['british-columbia'],
    hasChannel: [
      {
        type: 'online',
        description: {
          en: "Log in to your BC Parks account and book a pass. You may wait in an online queue. You can't book a pass by phone or on the camping reservations website.",
        },
        sdg: { accessURL: 'https://reserve.bcparks.ca' },
      },
      {
        type: 'online',
        description: { en: 'Check which parks need a pass, and the dates, time slots and exemptions.' },
        sdg: { accessURL: 'https://bcparks.ca/reservations/day-use-passes/' },
      },
    ],
    holdsRequirement: [
      {
        type: 'other',
        description: {
          en: 'You need a pass if you visit one of these parks on a day and at a time when passes are required.',
        },
      },
      {
        type: 'age',
        description: {
          en: "At Joffre Lakes, children aged 12 or younger don't need a pass if they are with a parent or guardian who has one.",
        },
      },
      {
        type: 'other',
        description: {
          en: "You don't need a day-use pass at Joffre Lakes, Garibaldi or Golden Ears if you have a valid overnight camping reservation. Carry your reservation details. At Mount Seymour, backcountry campers need a pass for the day they arrive.",
        },
      },
      {
        type: 'other',
        description: {
          en: "First Nations whose traditional territories overlap the park don't need a pass. Some other groups are exempt too, such as authorized researchers, volunteers and park-use permit holders.",
        },
      },
    ],
    hasInputType: [
      {
        description: {
          en: 'Log in with your BC Services Card account, or create an account with an email address and password. You must verify your email before you can book.',
        },
        sdg: { customName: { en: 'BC Parks account' } },
      },
      {
        description: { en: 'Show your pass to park staff when you arrive, on your phone or on paper.' },
        sdg: { customName: { en: 'Your day-use pass' } },
      },
    ],
    produces: [
      {
        type: 'permit',
        name: { en: 'Day-use pass' },
        description: {
          en: "Lets you enter for the date, time and place you booked. You can't transfer it to another person, date, time or location.",
        },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-800-689-9025',
        contactPage: 'https://bcparks.ca/contact/',
        openingHours: { en: '7 am to 7 pm Pacific time.' },
        sdg: {
          purpose: { en: 'BC Parks call centre, toll-free in Canada and the U.S.' },
        },
      },
      {
        hasTelephone: '1-519-858-6161',
        openingHours: { en: '7 am to 7 pm Pacific time.' },
        sdg: {
          purpose: { en: 'BC Parks call centre, international callers' },
        },
      },
      {
        hasEmail: 'parkinfo@gov.bc.ca',
        openingHours: { en: 'Emails are answered weekdays, 9 am to 5 pm Pacific time.' },
        sdg: {
          purpose: { en: 'Email questions' },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Park Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96344_01',
      },
      {
        name: { en: 'Park, Conservancy and Recreation Area Regulation' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/180_90_00',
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
