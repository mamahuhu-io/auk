---
title: "Responses, history & code generation"
description: "Inspect responses, revisit requests and generate integration code."
order: 48
---

## Inspect and reuse a response

Review status, timing, headers and body. Use formatting, search, copy or download tools where available. Responses may contain business data; review them before sharing.

Code generation creates a language/client example from the current request. Inspect the URL, headers, body and variables first. Generated code has not automatically been executed or integration-tested.

## Save a response as an example

After a successful HTTP response, choose **Save as example** in the response tools. Enter a name and save. The example includes the response status, headers, body and the request configuration used to obtain it.

Names belong to the current request. Saving with an existing name replaces that example; use a different name to keep both. Save the request in a local collection so the example can be kept with it. For an unsaved request, save the request to a collection after adding the example.

Examples can include sensitive response data and request credentials. Review them before exporting or sharing the collection. A saved example is separate from request history.

## What history retains

Use history to revisit requests and favorite useful entries. HTTP history retains the request, duration, status code and favorite flag; it is **not a complete response-body archive**. GraphQL history includes a response string. These are different retention behaviors.

History belongs to local app state. Copying a workspace directory or syncing Git does not automatically back up all history. Save reusable requests to collections and export responses you need to retain.

## Inspections and context actions

Request inspections identify some input and variable problems. Use their suggestions alongside the target API requirements. A clean inspection is not server-side validation or a guarantee of success.

Editor context actions depend on the selected value. They serve a different purpose from code generation and history tools.
