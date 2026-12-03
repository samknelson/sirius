import { FeedUpload as SharedUpload } from "@/components/wizards/framework/feed/FeedUpload";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";

export function FeedUpload(props: WizardStepComponentProps) {
  return <SharedUpload {...props} data={{ ...props.data, uploadMaxMb: 20 }} />;
}
