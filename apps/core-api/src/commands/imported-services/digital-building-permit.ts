import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const digitalBuildingPermit: ImportedService = {
  id: '7f7203c4-14e3-44ec-9188-16aa20ccde2f',
  content: {
    name: { en: 'Digital Building Permit' },
    description: {
      en: 'The Building Permit Hub is an online tool for applying for a building permit in B.C. communities that take part. It sends your application to the local government or First Nation that approves permits where you are building.\n\nYou can use it to:\n- see what your community asks for\n- fill out an application, save it and finish it later\n- upload drawings and other documents\n- ask someone else to help complete the application\n- follow your application after you submit it\n- check a design against the BC Energy and Zero Carbon Step Codes\n\nYour local government or First Nation reviews the application and makes the decision. Get all the permits you need before you start work.',
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfHousingAndMunicipalAffairs],
    addressee: ['everyone', 'businesses'],
    spatial: ['british-columbia'],
    isGroupedBy: ['building-or-renovating'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Log in to the Building Permit Hub to start or continue an application.' },
        sdg: { accessURL: 'https://buildingpermit.gov.bc.ca' },
      },
      {
        type: 'online',
        description: { en: 'Read how to apply, which projects need a permit and what to prepare.' },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/housing-tenancy/building-or-renovating/permits/building-permit-hub',
        },
      },
    ],
    holdsRequirement: [
      {
        type: 'other',
        description: {
          en: 'Your project must be in a community that uses the Building Permit Hub. You can look up your community on the Hub. If it is not there, contact your local government about how to apply.',
        },
      },
    ],
    hasInputType: [
      {
        description: { en: 'You need a Basic or Business BCeID to log in.' },
        sdg: { customName: { en: 'BCeID account' } },
      },
      {
        description: { en: 'The address of the building site, plus your contact and project details.' },
        sdg: { customName: { en: 'Contact, project and location information' } },
      },
      {
        description: {
          en: 'Building design drawings and site or survey plans. The Province has a standard checklist of what they should include.',
        },
        sdg: { customName: { en: 'Design drawings and site plans' } },
      },
      {
        description: { en: 'Most applicants need these.' },
        sdg: { customName: { en: 'Structural drawings' } },
      },
      {
        description: { en: 'Details of the services to the building site.' },
        sdg: { customName: { en: 'Site servicing information' } },
      },
      {
        description: {
          en: 'Shows how the design meets energy requirements. You can create a report with the Step Code tool in the Hub.',
        },
        sdg: { customName: { en: 'Step Code information' } },
      },
      {
        description: {
          en: 'Your community may ask for more, such as a plumbing permit or a geotechnical or arborist report.',
        },
        sdg: { customName: { en: 'Other permits and reports' } },
      },
    ],
    produces: [
      {
        type: 'decision',
        name: { en: 'Building permit decision' },
        description: {
          en: 'Your local government or First Nation checks that the application is complete, then reviews it against the BC Building Code and local bylaws.',
        },
      },
      {
        type: 'record-or-document',
        name: { en: 'Confirmation email' },
        description: { en: 'Includes the ID of your application.' },
      },
    ],
    contactPoint: [
      {
        hasEmail: 'digital.codes.permits@gov.bc.ca',
        contactPage:
          'https://www2.gov.bc.ca/gov/content/housing-tenancy/building-or-renovating/permits/building-permit-hub',
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'BC Building Code' },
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
