import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const healthCareerAccessProgram: ImportedService = {
  id: '6ea127ea-857a-4f69-828e-3ecb5fd3bed9',
  content: {
    name: { en: 'Health Career Access Program' },
    description: {
      en: 'The Health Career Access Program (HCAP) helps you start a health care job with little or no experience. You are hired first, then trained to be a health care assistant. The Province pays for your post-secondary education and gives you a weekly living allowance while you study.\n\nHow it works:\n- Send an expression of interest online. It takes less than 10 minutes. Send it only once.\n- Employers contact applicants as they need staff. There is no set timeline, and not everyone is contacted.\n- If you are hired, you do a paid orientation and start as a health care support worker.\n- You then study full time to be a health care assistant. This training is expected to take about one year.\n- After you register as a health care assistant, you must work for 12 months. If you do not, you must pay back the living allowance and other education costs.\n\nYou can log in with your BC Services Card to view your profile and keep your contact details up to date.',
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfHealth],
    addressee: ['workers-and-job-seekers'],
    spatial: ['british-columbia'],
    isGroupedBy: ['finding-or-losing-a-job'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Send your expression of interest, or log in to manage your profile.' },
        sdg: { accessURL: 'https://hcapparticipants.gov.bc.ca/' },
      },
      {
        type: 'online',
        description: { en: 'Read about the job, the requirements and each step of the program.' },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/employment-business/job-seekers-employees/find-a-job/health-care/health-care-worker',
        },
      },
    ],
    holdsRequirement: [
      {
        type: 'citizenship-or-immigration-status',
        description: { en: 'You must be a Canadian citizen or permanent resident.' },
      },
      {
        type: 'education',
        description: {
          en: 'You need English 10 or equivalent. The way your English is assessed depends on whether it is your first language. Some schools ask for more education.',
        },
      },
      {
        type: 'health-or-disability',
        description: { en: 'You must be physically able to do the job.' },
      },
      {
        type: 'other',
        description: {
          en: 'You must be able to communicate well in speech and writing, work well with others and on your own, and use related equipment.',
        },
      },
      {
        type: 'other',
        description: {
          en: 'You must have a criminal record check for people who work with children or vulnerable adults.',
        },
      },
    ],
    hasInputType: [
      {
        description: {
          en: 'For the expression of interest, have your name, phone number, email address, postal code, background information and the health region where you want to work.',
        },
        sdg: { customName: { en: 'Your contact and background details' } },
      },
      {
        description: { en: 'Use it to view and manage your profile.' },
        sdg: { customName: { en: 'BC Services Card login' } },
      },
      {
        description: {
          en: 'Be ready to give your COVID-19 and influenza immunization status, and to show immunity to other serious diseases that vaccines prevent.',
        },
        sdg: { customName: { en: 'Immunization information' } },
      },
    ],
    produces: [
      {
        type: 'certificate',
        name: { en: 'Health care assistant post-secondary certificate' },
        description: {
          en: 'You earn this only if an employer hires you and you finish the training. You can then register as a health care assistant.',
        },
      },
    ],
    contactPoint: [
      {
        hasEmail: 'HCAPInfoQuery@gov.bc.ca',
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Criminal Records Review Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96086_01',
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
