---
title: "GraphQL queries & variables"
description: "Prepare a query, JSON variables and authentication; inspect data and errors."
order: 43
---

## Create a query

Open GraphQL, enter the service endpoint and write a query. This is an example structure; use fields supported by your actual schema:

```graphql
query User($id: ID!) {
  user(id: $id) {
    id
    name
  }
}
```

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/graphql-query.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/graphql-query.webp" alt="Local GraphQL query, schema and successful response" width="2304" height="1242" loading="lazy" decoding="async" /></a>
  <figcaption>Local GraphQL query, schema and successful response. macOS English UI · Demo data · Open full size.</figcaption>
</figure>

## Variables and authentication

Enter JSON such as `{"id":"usr_01"}` in the variables area. GraphQL `$id` is a query input, while an Auk placeholder such as `<<API_URL>>` substitutes request configuration.

Configure the required headers and authentication. Use schema/documentation browsing when the server permits it. Disabled introspection does not imply the query endpoint itself is unavailable.

## Read the result

Inspect HTTP status, `data` and `errors`. HTTP 200 can contain GraphQL execution errors, and partial data may accompany errors.

## Organize queries

Save queries to GraphQL collections and use their own import/export entry. Do not overwrite GraphQL data with HTTP collection file assumptions.

See [realtime connections](/docs/requests/realtime/) for dedicated protocol tools.
