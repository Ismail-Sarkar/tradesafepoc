const fetch = require("cross-fetch");
const { getTradesafeAuthToken } = require("../auth/tradesafe.auth");
const {
  ApolloClient,
  InMemoryCache,
  HttpLink,
} = require("@apollo/client/core");

const TRADESAFE_GRAPHQL_URL =
  process.env.TRADESAFE_GRAPHQL_URL ||
  "https://api-developer.tradesafe.dev/graphql";

const getSecureClient = async () => {
  const tradesafeApiToken = await getTradesafeAuthToken();

  const client = new ApolloClient({
    link: new HttpLink({
      uri: TRADESAFE_GRAPHQL_URL,
      fetch,
      headers: {
        Authorization: `Bearer ${tradesafeApiToken?.access_token}`,
      },
    }),
    cache: new InMemoryCache(),
    defaultOptions: {
      query: {
        fetchPolicy: "no-cache",
        errorPolicy: "all",
      },
      mutate: {
        fetchPolicy: "no-cache",
        errorPolicy: "all",
      },
    },
  });

  return client;
};

module.exports = { getSecureClient };
