/**
 * FormForge - Shared Sample Mock Schema
 * Used across server.js, api/index.js, and bin/cli.js for offline/demo testing.
 */

export const SAMPLE_MOCK_SCHEMA = {
  success: true,
  url: 'https://docs.google.com/forms/d/e/1FAIpQLScMockFormSample2026/viewform',
  formId: '1FAIpQLScMockFormSample2026',
  formAction: 'https://docs.google.com/forms/d/e/1FAIpQLScMockFormSample2026/formResponse',
  title: 'Khảo sát Nghiên cứu Hành vi Khách hàng & Chất lượng Dịch vụ (Đề tài Mẫu)',
  description: 'Đề tài nghiên cứu định lượng khảo sát mức độ hài lòng và lòng trung thành thương hiệu',
  fbzx: '-8492019482019482',
  requiresLogin: false,
  pageCount: 2,
  pageHistory: '0,1',
  sections: [
    { index: 0, title: 'Phần 1: Thông tin nhân khẩu học', questionCount: 2 },
    { index: 1, title: 'Phần 2: Khảo sát mức độ hài lòng', questionCount: 4 }
  ],
  questionCount: 6,
  questions: [
    {
      id: 101,
      entryId: 'entry.101001',
      rawEntryId: '101001',
      title: 'Giới tính của bạn',
      type: 'RADIO',
      sectionIndex: 0,
      sectionTitle: 'Phần 1: Thông tin nhân khẩu học',
      isRequired: true,
      options: ['Nam', 'Nữ']
    },
    {
      id: 102,
      entryId: 'entry.101002',
      rawEntryId: '101002',
      title: 'Độ tuổi của bạn',
      type: 'RADIO',
      sectionIndex: 0,
      sectionTitle: 'Phần 1: Thông tin nhân khẩu học',
      isRequired: true,
      options: ['Dưới 22 tuổi', 'Từ 22 - 30 tuổi', 'Trên 30 tuổi']
    },
    {
      id: 103,
      entryId: 'entry.201001',
      rawEntryId: '201001',
      title: 'HL1: Tôi cảm thấy giao diện và tốc độ phản hồi rất nhanh chóng',
      type: 'SCALE_LIKERT',
      sectionIndex: 1,
      sectionTitle: 'Phần 2: Khảo sát mức độ hài lòng',
      isRequired: true,
      options: ['1', '2', '3', '4', '5']
    },
    {
      id: 104,
      entryId: 'entry.201002',
      rawEntryId: '201002',
      title: 'HL2: Nhân viên hỗ trợ giải đáp nhiệt tình và thỏa đáng',
      type: 'SCALE_LIKERT',
      sectionIndex: 1,
      sectionTitle: 'Phần 2: Khảo sát mức độ hài lòng',
      isRequired: true,
      options: ['1', '2', '3', '4', '5']
    },
    {
      id: 105,
      entryId: 'entry.201003',
      rawEntryId: '201003',
      title: 'TT1: Tôi sẵn sàng tiếp tục sử dụng dịch vụ trong tương lai',
      type: 'SCALE_LIKERT',
      sectionIndex: 1,
      sectionTitle: 'Phần 2: Khảo sát mức độ hài lòng',
      isRequired: true,
      options: ['1', '2', '3', '4', '5']
    },
    {
      id: 106,
      entryId: 'entry.301001',
      rawEntryId: '301001',
      title: 'Ý kiến đóng góp khác để chúng tôi cải thiện dịch vụ',
      type: 'PARAGRAPH',
      sectionIndex: 1,
      sectionTitle: 'Phần 2: Khảo sát mức độ hài lòng',
      isRequired: false,
      options: []
    }
  ]
};
