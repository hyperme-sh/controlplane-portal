"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAiInference } from "@/hooks/use-ai";

export function AiPage() {
  const infer = useAiInference();
  const [model, setModel] = useState("gpt-4o-mini");
  const [prompt, setPrompt] = useState("Hello");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">AI usage</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Metered inference (ai-service). Token usage and cost appear in the
          response.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Inference</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label htmlFor="model">Model</Label>
            <Input
              id="model"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="prompt">User message</Label>
            <Input
              id="prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
          </div>
          <Button
            type="button"
            disabled={infer.isPending}
            onClick={() =>
              infer.mutate({
                model,
                prompt,
                billing_mode: "none",
              })
            }
          >
            Run
          </Button>
          {infer.data && (
            <pre className="max-h-64 overflow-auto rounded-md border bg-muted/40 p-3 text-xs">
              {JSON.stringify(infer.data, null, 2)}
            </pre>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
