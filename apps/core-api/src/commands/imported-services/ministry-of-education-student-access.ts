import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const ministryOfEducationStudentAccess: ImportedService = {
  id: '2690d808-71b9-4293-9510-fae615d4919f',
  content: {
    name: { en: 'Ministry of Education Student Access' },
    description: {
      en: "A Personal Education Number (PEN) is the nine-digit number you are assigned when you enter B.C.'s school system. It is not the same as your school student ID. Use GetMyPEN to request your number online.\n\nYou can use your PEN to order high school transcripts and graduation certificates, send transcripts to colleges and universities, and see your scholarships and exam or assessment results.\n\nIf you are a student now, or the parent or guardian of one, the fastest way to get the number is to ask the school's main office or the school district. It is also on transcripts and report cards, and in the MyEducation BC Family Portal.\n\nIf you are a former student, you can also update the name, gender or date of birth linked to your PEN.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfEducationAndChildCare],
    addressee: ['students'],
    spatial: ['british-columbia'],
    isGroupedBy: ['going-to-school'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Log in to GetMyPEN to request your number.' },
        sdg: { accessURL: 'https://getmypen.gov.bc.ca' },
      },
      {
        type: 'online',
        description: { en: 'Read about PENs and other ways to find yours.' },
        sdg: { accessURL: 'https://www2.gov.bc.ca/gov/content/education-training/k-12/support/pen-services/pen' },
      },
      {
        type: 'online',
        description: { en: 'Update the personal information linked to your PEN, if you are a former student.' },
        sdg: { accessURL: 'https://www2.gov.bc.ca/gov/content/education-training/k-12/support/pen-services/updating' },
      },
    ],
    holdsRequirement: [
      {
        type: 'education',
        description: {
          en: 'You may have a PEN if you went to a B.C. school from kindergarten to Grade 12 since 1993, wrote a provincial exam since 1986, or went to a B.C. public college or university since 1998.',
        },
      },
      {
        type: 'education',
        description: {
          en: 'Only former students can update their information online. If you are in school now, ask your school to make the change.',
        },
      },
    ],
    hasInputType: [
      {
        description: {
          en: 'You need one of these to log in. Set up the app or register for a Basic BCeID before you start.',
        },
        sdg: { customName: { en: 'BC Services Card app or Basic BCeID' } },
      },
    ],
    produces: [
      {
        type: 'information',
        name: { en: 'Personal Education Number (PEN)' },
        description: { en: 'Your nine-digit number for B.C. education services.' },
      },
    ],
    contactPoint: [
      {
        hasEmail: 'PENS.Coordinator@gov.bc.ca',
        contactPage: 'https://www2.gov.bc.ca/gov/content/education-training/k-12/support/pen-services/pen',
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'School Act, section 170.1 (Personal education numbers)' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96412_11',
      },
    ],
    sdg: {
      answers: {
        holdsRequirement: 'listed',
        hasInputType: 'listed',
      },
    },
  },
};
