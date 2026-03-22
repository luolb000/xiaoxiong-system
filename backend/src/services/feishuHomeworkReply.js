function withPrefix(studentName, text) {
  return studentName ? `${studentName}，${text}` : text;
}

function buildPendingQuestionText(studentName, clarificationQuestion = '') {
  const fallback = '\u8fd9\u5f20\u662f\u4eca\u5929\u65b0\u5e03\u7f6e\u7684\uff0c\u8fd8\u662f\u5df2\u7ecf\u5199\u5b8c\u7684\uff1f';
  return withPrefix(studentName, clarificationQuestion || fallback);
}

function buildExecutionFailureText(studentName) {
  return withPrefix(studentName, '\u56fe\u7247\u6211\u6536\u5230\u4e86\uff0c\u4f46\u521a\u624d\u5904\u7406\u6ca1\u8dd1\u901a\u3002\u4f60\u5148\u4e0d\u7528\u91cd\u590d\u53d1\uff0c\u6211\u8fd9\u8fb9\u4f1a\u7ee7\u7eed\u515c\u5e95\u5904\u7406\u3002');
}

function buildNonTodayReplyText(studentName) {
  return withPrefix(studentName, '\u770b\u8d77\u6765\u8fd9\u662f\u5386\u53f2\u002f\u6d4b\u8bd5\u002f\u975e\u5f53\u5929\u56fe\u7247\uff0c\u6211\u5148\u4e0d\u6309\u4eca\u5929\u4f5c\u4e1a\u5165\u5e93\uff0c\u4e5f\u4e0d\u89e6\u53d1\u4eca\u5929\u7684\u767b\u8bb0\u6216\u6279\u6539\u3002');
}

function formatSubjectLabel(subject) {
  const normalized = String(subject || '').trim().toLowerCase();
  if (normalized === 'math') return '\u6570\u5b66';
  if (normalized === 'chinese') return '\u8bed\u6587';
  if (normalized === 'english') return '\u82f1\u8bed';
  return '';
}

function buildCompletedHomeworkText(studentName, executionResult) {
  const subjectLabel = formatSubjectLabel(executionResult?.result?.submit?.subject);
  const text = subjectLabel
    ? `\u6536\u5230\uff0c\u4eca\u5929\u7684${subjectLabel}\u4f5c\u4e1a\u6211\u5148\u5e2e\u4f60\u8bb0\u6210\u5df2\u5b8c\u6210\u4e86\u3002`
    : '\u6536\u5230\uff0c\u8fd9\u4efd\u4f5c\u4e1a\u6211\u5148\u5e2e\u4f60\u8bb0\u6210\u5df2\u5b8c\u6210\u4e86\u3002';
  return withPrefix(studentName, text);
}

function buildReplyEnvelope({ nextStep, clarificationSessionId, studentName, executionResult, clarificationQuestion }) {
  if (executionResult?.error) {
    return {
      reply_type: 'text',
      text: buildExecutionFailureText(studentName),
      follow_up_hint: executionResult.error,
      effect: 'warning'
    };
  }

  if (nextStep === 'analyze_then_confirm') {
    return {
      reply_type: 'text',
      text: executionResult?.result?.confirm
        ? withPrefix(studentName, '收到，这页我已经按今天作业登记好了。')
        : withPrefix(studentName, '收到，我先按今天作业识别。'),
      follow_up_hint: '后续可继续走 assignment-book analyze + confirm 链路',
      effect: executionResult?.result?.confirm ? 'success' : 'info'
    };
  }

  if (nextStep === 'analyze_assignment_book') {
    return {
      reply_type: 'text',
      text: executionResult?.executed
        ? withPrefix(studentName, '收到，我来识别今天的作业。')
        : withPrefix(studentName, '收到，我先按今天作业处理。'),
      follow_up_hint: '后续可继续走 assignment-book analyze 链路',
      effect: executionResult?.executed ? 'success' : 'info'
    };
  }

  if (nextStep === 'submit_and_grade') {
    return {
      reply_type: 'text',
      text: executionResult?.executed
        ? buildCompletedHomeworkText(studentName, executionResult)
        : withPrefix(studentName, '\u6536\u5230\uff0c\u6211\u5148\u6309\u5df2\u5b8c\u6210\u4f5c\u4e1a\u767b\u8bb0\u3002'),
      follow_up_hint: '\u540e\u7eed\u53ef\u7ee7\u7eed\u8d70 submit-images \u94fe\u8def',
      effect: executionResult?.executed ? 'success' : 'info'
    };
  }

  if (nextStep === 'ask_student') {
    return {
      reply_type: 'text',
      text: buildPendingQuestionText(studentName, clarificationQuestion),
      follow_up_hint: clarificationSessionId ? `后续回复需带 clarification_session_id=${clarificationSessionId}` : '等待学生补充说明',
      effect: 'question'
    };
  }

  if (nextStep === 'ignore_non_today') {
    return {
      reply_type: 'text',
      text: buildNonTodayReplyText(studentName),
      follow_up_hint: '命中历史/测试/非当天图片分流，未触发今天作业链路',
      effect: 'info'
    };
  }

  return {
    reply_type: 'text',
    text: withPrefix(studentName, '收到。'),
    follow_up_hint: '',
    effect: 'info'
  };
}

function buildClarificationResolvedReply({ resolvedAction, matchedPlanIds = [], studentName, executionResult }) {
  if (executionResult?.error) {
    return {
      reply_type: 'text',
      text: buildExecutionFailureText(studentName),
      follow_up_hint: executionResult.error,
      effect: 'warning'
    };
  }

  if (resolvedAction === 'submit_and_grade') {
    return {
      reply_type: 'text',
      text: executionResult?.executed
        ? buildCompletedHomeworkText(studentName, executionResult)
        : withPrefix(studentName, '\u597d\uff0c\u6211\u5148\u6309\u5df2\u5b8c\u6210\u4f5c\u4e1a\u767b\u8bb0\u3002'),
      follow_up_hint: matchedPlanIds.length ? 'matched_plan_ids=' + matchedPlanIds.join(',') : '',
      effect: 'success'
    };
  }

  if (resolvedAction === 'analyze_assignment_book') {
    return {
      reply_type: 'text',
      text: executionResult?.result?.confirm
        ? withPrefix(studentName, '好，我已经按今天作业登记好了。')
        : executionResult?.executed
          ? withPrefix(studentName, '好，我已经按今天作业开始识别了。')
          : withPrefix(studentName, '好，我按今天作业来处理。'),
      follow_up_hint: '',
      effect: executionResult?.result?.confirm ? 'success' : 'info'
    };
  }

  if (resolvedAction === 'ignore_non_today') {
    return {
      reply_type: 'text',
      text: buildNonTodayReplyText(studentName),
      follow_up_hint: '',
      effect: 'info'
    };
  }

  return {
    reply_type: 'text',
    text: withPrefix(studentName, '我还对不上具体作业，叫家长帮我看一下会更稳。'),
    follow_up_hint: '',
    effect: 'warning'
  };
}

function buildClarificationQuestionRecordText() {
  return '请补充说明这张图片对应哪项作业';
}

function buildEventFallbackReply({ studentName, hasImages = false, needsClarification = false }) {
  if (needsClarification) {
    return {
      reply_type: 'text',
      text: withPrefix(studentName, '直接说一句“今天新布置的”或者“已经写完了”就行。'),
      follow_up_hint: '',
      effect: 'question'
    };
  }

  return {
    reply_type: 'text',
    text: withPrefix(studentName, hasImages ? '图片收到了，我再试一次。' : '先把作业图片发我；如果要补充说明，直接说科目或“已写完”就行。'),
    follow_up_hint: '',
    effect: 'info'
  };
}

module.exports = {
  buildReplyEnvelope,
  buildClarificationResolvedReply,
  buildPendingQuestionText,
  buildClarificationQuestionRecordText,
  buildEventFallbackReply
};
