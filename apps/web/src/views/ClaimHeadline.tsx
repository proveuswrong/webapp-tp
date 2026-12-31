import { claimDocument } from "@truth-post/content";
import type { Claim } from "@truth-post/sdk";
import { useContent } from "../shell/useContent.ts";

/** The verified manifest of a claim; `fallbackHeadline` names the claim by its chain identity when the manifest is unavailable. */
export function useClaimManifest(claim: Claim) {
	return useContent(claim.claimManifestCid, claimDocument.read);
}

export function fallbackHeadline(claim: Claim): string {
	return `Claim ${claim.claimId.toString()}`;
}
