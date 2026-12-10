import next from "eslint-config-next";

const config = [...next, { ignores: ["src/generated/**"] }];
export default config;
