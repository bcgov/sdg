import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const studentaidBc: ImportedService = {
  id: 'faac48e1-2d5d-4358-ae64-4edd0e1e5476',
  content: {
    name: { en: 'StudentAid BC' },
    description: {
      en: 'StudentAid BC helps B.C. residents pay for post-secondary education with student loans, grants, scholarships and other programs. It adds to your own savings, income and family support. It does not replace them.\n\nYou use one application for B.C. and Canada student loans and grants, for full-time or part-time studies. How much you get depends on your financial need.\n\nIn your online Student Account you can:\n\n- apply and upload documents\n- check the status of your application\n- see and accept your assessment, which shows how much you may get\n\nStudentAid BC also has programs for people who need help repaying their loans.',
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfPostSecondaryEducationAndFutureSkills],
    addressee: ['students'],
    spatial: ['british-columbia'],
    isGroupedBy: ['going-to-school'],
    hasChannel: [
      {
        type: 'online',
        description: {
          en: 'Find out about funding and start your application. You can apply from when applications open, usually in June, until 6 weeks before your study period ends.',
        },
        sdg: { accessURL: 'https://studentaidbc.ca/' },
      },
      {
        type: 'online',
        description: { en: 'Log in to your Student Account to apply, upload documents or check your status.' },
        sdg: { accessURL: 'https://sims.studentaidbc.ca/student/' },
      },
      {
        type: 'phone',
        description: {
          en: 'Talk to StudentAid BC about your application at 1-800-561-1818. From outside North America, call +1-778-309-4621.',
        },
        openingHours: { en: 'Monday to Friday, 9 am to 4 pm Pacific Time.' },
      },
      {
        type: 'email',
        description: {
          en: 'Send documents or ask to cancel at StudentAidBC@gov.bc.ca. For status updates, use your Student Account or call.',
        },
      },
      {
        type: 'mail',
        description: { en: 'StudentAid BC, PO Box 9173, Stn Prov Govt, Victoria BC V8W 9H7' },
      },
    ],
    holdsRequirement: [
      {
        type: 'citizenship-or-immigration-status',
        description: { en: 'You must be a Canadian citizen, a permanent resident or a protected person.' },
      },
      {
        type: 'residency',
        description: {
          en: 'You must be a B.C. resident. This usually means you, or your parents if you are a dependent student, last lived in B.C. for 12 months in a row. Some newer permanent residents and protected persons also qualify.',
        },
      },
      {
        type: 'education',
        description: {
          en: 'You must be enrolled in an eligible program at a school that StudentAid BC has approved, called a designated school. All public universities, colleges and institutes in B.C. are designated. Extra rules apply to private schools and schools outside B.C.',
        },
      },
      {
        type: 'education',
        description: {
          en: 'Full-time funding needs at least 60% of a full course load, or 40% if you have a permanent, persistent or prolonged disability.',
        },
      },
      {
        type: 'education',
        description: { en: 'You must make progress and keep satisfactory grades in each study period.' },
      },
      {
        type: 'income',
        description: {
          en: 'You must show financial need. StudentAid BC looks at your education costs and resources. This can include income from your parents, spouse or partner.',
        },
      },
      {
        type: 'proof-of-identity',
        description: { en: 'You must have a valid Canadian social insurance number.' },
      },
      {
        type: 'other',
        description: { en: 'You can apply to only one province or territory for student aid.' },
      },
      {
        type: 'other',
        description: {
          en: 'You may not be eligible if you have defaulted on a student loan, are restricted from StudentAid BC funding, are in jail or have an outstanding arrest warrant.',
        },
      },
    ],
    hasInputType: [
      {
        description: { en: 'You use it to log in and create your Student Account.' },
        sdg: { customName: { en: 'BC Services Card account' } },
      },
      {
        type: 'social-insurance-number',
        description: {
          en: 'You add it to your Student Account. It can take up to 72 hours to verify, and you can apply after that.',
        },
      },
      {
        description: {
          en: 'You do not need to upload it to apply, but file it first. StudentAid BC checks your income with the Canada Revenue Agency. Your application may be delayed if you, or your parents, spouse or partner if they apply, have not filed.',
        },
        sdg: { customName: { en: 'Income tax return for last year' } },
      },
      {
        description: { en: 'Details about your school, program, study dates and finances.' },
        sdg: { customName: { en: 'Program and financial information' } },
      },
      {
        description: {
          en: 'Only if your application needs it. They get an email with a link and log in with their own BC Services Card account after you submit.',
        },
        sdg: { customName: { en: 'Information from your parents or partner' } },
      },
    ],
    produces: [
      {
        type: 'decision',
        name: { en: 'Notice of Assessment' },
        description: {
          en: 'Shows the type and amount of funding you may get and when. You must accept it before you can receive funding.',
        },
      },
      {
        type: 'payment-or-benefit',
        name: { en: 'Student loans and grants' },
        description: {
          en: 'Money goes to your bank account or your school after your school confirms you are enrolled. You must repay loans. Repayment of full-time loans starts 6 months after your studies end.',
        },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-800-561-1818',
        hasEmail: 'StudentAidBC@gov.bc.ca',
        contactPage: 'https://studentaidbc.ca/contact-information',
        openingHours: { en: 'Monday to Friday, 9 am to 4 pm Pacific Time.' },
        sdg: {
          purpose: { en: 'StudentAid BC, toll-free in Canada and the U.S.' },
        },
      },
      {
        hasTelephone: '+1-778-309-4621',
        openingHours: { en: 'Monday to Friday, 9 am to 4 pm Pacific Time.' },
        sdg: {
          purpose: { en: 'StudentAid BC, outside North America' },
        },
      },
      {
        hasTelephone: '1-888-815-4514',
        contactPage: 'https://protege-secure.csnpe-nslsc.canada.ca/en/public/contact/contact-us',
        sdg: {
          purpose: { en: 'Loan payments, balances and repayment (National Student Loans Service Centre)' },
        },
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
