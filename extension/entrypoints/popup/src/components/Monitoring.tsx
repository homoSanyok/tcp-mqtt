import type { ReactNode } from 'react';

import { Bubble, BubbleContent } from '@/components/ui/bubble';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Message, MessageContent, MessageFooter, MessageHeader } from '@/components/ui/message';
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller';

import type { MqttMessage } from '../../../background';

const timeFormat = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

interface MonitoringProps {
  messages: MqttMessage[] | null | undefined;
}

export function Monitoring({ messages }: MonitoringProps): ReactNode {
  return (
    <Card className="min-h-0 gap-4">
      <CardHeader className="shrink-0">
        <p className="text-label">Disconnect to change settings</p>
      </CardHeader>
      <CardContent className="min-h-0 flex-1">
        {messages?.length ? (
          <MessageScrollerProvider autoScroll defaultScrollPosition="end">
            <MessageScroller className="-me-3 w-auto">
              <MessageScrollerViewport className="pe-3" aria-label="MQTT messages">
                <MessageScrollerContent className="gap-0">
                  {[...messages].reverse().map(({ id, time, source, topic, topicAlias, payload, payloadEncoding, payloadTruncated }) => (
                    <MessageScrollerItem key={id} messageId={String(id)} className="py-2">
                      <Message align={source === 'broker' ? 'start' : 'end'}>
                        <MessageContent className="gap-1">
                          <MessageHeader>
                            <time className="text-label tabular-nums" dateTime={new Date(time).toISOString()}>
                              {timeFormat.format(time)}
                            </time>
                          </MessageHeader>
                          {payload !== undefined && (
                            <Bubble variant={source === 'client' ? 'default' : 'muted'} className="max-w-full">
                              <BubbleContent className="flex items-center gap-2 py-1.5">
                                <span className="text-general min-w-0 truncate font-mono text-inherit">
                                  {payloadEncoding === 'base64' && 'Base64: '}
                                  {payload || 'Empty message'}
                                </span>
                                {payloadTruncated && (
                                  <span className="text-label shrink-0 text-inherit" title="Only the start of the message is shown">
                                    Over 64 KiB
                                  </span>
                                )}
                              </BubbleContent>
                            </Bubble>
                          )}
                          <MessageFooter className="group-data-[align=end]/message:text-right">
                            <span className="text-label min-w-0 wrap-break-word">
                              {topic || `Topic alias ${topicAlias}`}
                            </span>
                          </MessageFooter>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                  ))}
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton aria-label="Jump to the latest messages" />
            </MessageScroller>
          </MessageScrollerProvider>
        ) : (
          <p className="text-label grid h-full place-items-center text-center">No messages yet</p>
        )}
      </CardContent>
    </Card>
  );
}
