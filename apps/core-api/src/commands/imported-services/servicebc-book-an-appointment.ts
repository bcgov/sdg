import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const servicebcBookAnAppointment: ImportedService = {
  id: '5f69dc14-5534-4502-b335-a6d0e63ced07',
  content: {
    name: { en: 'ServiceBC - Book an Appointment' },
    description: {
      en: "Book a time to visit a Service BC office in person. Service BC offices help with many provincial government services, such as verifying your identity for a BC Services Card account, registering for a BCeID and getting a marriage licence.\n\nServices vary by office, and some offices don't take appointments. Before you book, check that the office offers the service you need. You may also be able to use the service online instead.\n\nThis service isn't for ICBC driver licensing offices. Book those visits with ICBC.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfCitizensServices],
    addressee: ['everyone'],
    spatial: ['british-columbia'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Book your appointment. You need to log in to confirm it.' },
        sdg: { accessURL: 'https://appointments.servicebc.gov.bc.ca/login' },
      },
      {
        type: 'online',
        description: { en: 'Find a Service BC office and check its services, address and hours.' },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/governments/organizational-structure/ministries-organizations/ministries/citizens-services/servicebc',
        },
      },
    ],
    hasInputType: [
      {
        description: { en: 'Have one of these ready. You need to log in to confirm your appointment.' },
        sdg: { customName: { en: 'BC Services Card app or Basic BCeID' } },
      },
      {
        description: { en: 'What you need to bring depends on the service. Check before your visit.' },
        sdg: { customName: { en: 'Documents for your visit' } },
      },
    ],
    produces: [
      {
        type: 'appointment',
        name: { en: 'Service BC appointment' },
        description: { en: 'A booked time at the office you choose.' },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-800-663-7867',
        contactPage: 'https://www2.gov.bc.ca/gov/content/home/get-help-with-government-services',
        openingHours: { en: 'Monday to Friday, 7:30 am to 5 pm Pacific time. Closed on B.C. statutory holidays.' },
        sdg: {
          purpose: { en: 'Service BC, toll-free in Canada and the U.S.' },
        },
      },
      {
        hasTelephone: '1-604-660-2421',
        openingHours: { en: 'Monday to Friday, 7:30 am to 5 pm Pacific time. Closed on B.C. statutory holidays.' },
        sdg: {
          purpose: { en: 'Service BC, outside Canada and the U.S.' },
        },
      },
    ],
    sdg: {
      answers: {
        hasInputType: 'listed',
      },
    },
  },
};
